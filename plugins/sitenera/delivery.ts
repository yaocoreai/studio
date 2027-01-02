import { projectModel } from "@sitenera/studio-runtime/project";
import { unzipSync, zipSync, strToU8 } from "fflate";
import type {
  pluginStorage,
  useEncryption,
  useExtensionServices,
  projectFiles,
} from "@studio/sdk/react";
import type { Build } from "./publish";

type Files = ReturnType<typeof projectFiles>;
type Store = ReturnType<typeof pluginStorage>;
type Box = ReturnType<typeof useEncryption>;
function ensure(v: unknown, code = "SNAPSHOT_MISMATCH"): asserts v {
  if (!v) throw Error(code);
}
export function encode(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
export const decode = (data: string) =>
  Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
async function compress(value: unknown) {
  const stream = new Blob([JSON.stringify(value)])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function expand(bytes: Uint8Array<ArrayBuffer>) {
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).json();
}
export async function hash(value: string) {
  const data = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(data), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export const revision = (v: Omit<Build, "revision">) =>
  hash(JSON.stringify([v.theme, v.output, v.source, v.media]));
export async function snapshot(
  files: Files,
  theme: string,
  cms?: import("@sitenera/sdk/service").ServiceClient,
) {
  const entries = unzipSync(
    new Uint8Array(await (await files.pack()).arrayBuffer()),
  );
  const config = projectModel(JSON.parse(new TextDecoder().decode(entries["project.json"])));
  ensure(
    config.mode === (cms ? "service" : "static") && config.version === 2,
    "INVALID_PROJECT",
  );
  if (cms) {
    ensure(
      config.mode === "service" && config.siteId === cms.siteId &&
        new URL(config.url).origin === cms.origin &&
        (config.ssgTheme ?? "native") === theme,
      "SITE_MISMATCH",
    );
    const frozen = await cms.readStaticSnapshot();
    const source: Record<string, string> = {
      "cms.json": encode(strToU8(JSON.stringify(frozen))),
    };
    for (const key of Object.keys(entries).sort()) {
      if (!key.endsWith("/") && key.startsWith("themes/" + theme + "/"))
        source[key] = encode(entries[key]);
    }
    ensure(source["themes/" + theme + "/manifest.ts"], "THEME_REVIEW_REQUIRED");
    return source;
  }
  const source: Record<string, string> = {};
  for (const key of Object.keys(entries).sort()) {
    if (key.endsWith("/")) continue;
    if (
      /^(?:site\.json|manifest\.json|(?:pages|data|resources\/local)\/)/.test(
        key,
      ) ||
      key.startsWith("themes/" + theme + "/")
    )
      source[key] = encode(entries[key]);
  }
  return source;
}
export function archive(build: Build) {
  const files: Record<string, Uint8Array> = {
    ".studio-package.json": strToU8(
      JSON.stringify({
        format: "studio-project",
        version: 1,
        extension: ".sitenera",
        plugin: "sitenera",
        entry: "project.json",
      }),
    ),
    "project.json": strToU8(
      JSON.stringify({ version: 2, mode: "static", theme: build.theme }),
    ),
    "data/": new Uint8Array(),
    "pages/": new Uint8Array(),
    "resources/local/": new Uint8Array(),
  };
  for (const [name, body] of Object.entries(build.source)) {
    ensure(
      /^(site\.json|manifest\.json|(?:pages|data|resources\/local)\/.+)$/.test(
        name,
      ) || name.startsWith("themes/" + build.theme + "/"),
    );
    files[name] = decode(body);
  }
  return new Blob([new Uint8Array(zipSync(files, { level: 1 }))]);
}

type Index = { parts: number; bytes: number };
export async function rememberChunks(
  store: Store,
  box: Box,
  key: string,
  build: Build,
) {
  const data = await compress(build);
  ensure(data.length <= 47 * 1024 * 1024, "STORAGE_LIMIT");
  const created: [string, string][] = [];
  try {
    for (let i = 0; i < data.length; i += 384 * 1024) {
      const name = "chunk-" + key + "-" + created.length;
      const sealed = await box.encrypt(data.slice(i, i + 384 * 1024));
      created.push([name, await store.write(name, sealed, null)]);
      ensure((await store.read(name))?.value === sealed, "SNAPSHOT_FAILED");
    }
    await store.write(key, { parts: created.length, bytes: data.length }, null);
  } catch (e) {
    for (const [name, rev] of created)
      await store.remove(name, rev).catch(() => {});
    throw e;
  }
}
export async function loadChunks(store: Store, box: Box, key: string) {
  const item = (await store.read(key))?.value;
  if (typeof item === "string")
    return JSON.parse(String(await box.decrypt(item))) as Build;
  const index = item as Index;
  ensure(
    index &&
      Number.isInteger(index.bytes) &&
      index.bytes > 0 &&
      index.bytes <= 64 * 1024 * 1024 &&
      index.parts === Math.ceil(index.bytes / (384 * 1024)),
  );
  const bytes = new Uint8Array(index.bytes);
  for (let i = 0; i < index.parts; i++) {
    const text = (await store.read("chunk-" + key + "-" + i))?.value;
    ensure(typeof text === "string");
    const chunk = await box.decrypt(text);
    const offset = i * 384 * 1024;
    ensure(
      chunk instanceof Uint8Array &&
        chunk.length === Math.min(bytes.length - offset, 384 * 1024),
    );
    bytes.set(chunk, offset);
  }
  const build = (await expand(bytes)) as Build;
  ensure(
    (build.format === undefined || build.format === 2) &&
      (await revision(build)) === build.revision,
  );
  return build;
}
export async function transfer(
  services: ReturnType<typeof useExtensionServices>,
  project: string,
  theme: string,
  kind: "build" | "publish",
  value: Record<string, string>,
  signal: AbortSignal,
) {
  const payload = encode(await compress(value));
  const call = async (operation: string, args: Record<string, unknown> = {}) =>
    JSON.parse(
      (await services.call(
        "sitenera.render",
        { project, theme, operation, ...args },
        {
          timeout: 30000,
          ...(operation !== "close" && { signal }),
        },
      )) as string,
    );
  const { token } = await call(kind);
  const close = () => call("close", { token }).catch(() => {});
  let keep = false;
  try {
    let index = 0;
    for (let i = 0; i < payload.length; i += 384 * 1024)
      await call("append", {
        token,
        index: index++,
        data: payload.slice(i, i + 384 * 1024),
      });
    await call("finish", { token, index });
    const start = Date.now();
    while (Date.now() - start < 165000) {
      const status = await call("status", { token });
      if (status.error) throw Error(status.error);
      if (status.pending) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      if (kind === "publish") {
        const loopback = /^http:\/\/127\.0\.0\.1:\d+\/$/;
        ensure(
          loopback.test(status.url) &&
            Object.values(status.domains ?? {}).every(
              (address) =>
                typeof address === "string" && loopback.test(address),
            ),
          "INVALID_SERVER",
        );
        keep = true;
        return {
          server: {
            url: String(status.url),
            domains: status.domains as Record<string, string>,
            commit: String(status.commit),
            close,
          },
        };
      }
      ensure(status.count > 0 && status.count <= 512);
      const parts = [];
      for (let i = 0; i < status.count; i++)
        parts.push((await call("read", { token, index: i })).data);
      const output = (await expand(decode(parts.join("")))) as Record<
        string,
        string
      >;
      ensure(output["index.html"], "INVALID_OUTPUT");
      return { output };
    }
    throw Error("BUILD_TIMEOUT");
  } finally {
    if (!keep) await close();
  }
}
export function previewHtml(output: Record<string, string>, path: string) {
  if (!output[path]) return "";
  const read = (s: string) => new TextDecoder().decode(decode(s));
  const prefix = path.match(/^_sites\/[^/]+\//)?.[0] ?? "";
  const doc = document.implementation.createHTMLDocument("");
  doc.documentElement.innerHTML = read(output[path]);
  for (const el of doc.querySelectorAll(
    "script,base,iframe,object,embed,meta[http-equiv]",
  ))
    el.remove();
  for (const el of doc.querySelectorAll("link")) {
    const name = prefix + (el.getAttribute("href") || "").replace(/^\//, "");
    if (el.rel === "stylesheet" && output[name]) {
      const style = doc.createElement("style");
      style.textContent = read(output[name]).replace(/<\/style/gi, "<\\/style");
      el.replaceWith(style);
    } else el.remove();
  }
  for (const el of doc.querySelectorAll("img")) {
    const name = prefix + (el.getAttribute("src") || "").replace(/^\//, "");
    const ext = name.split(".").pop()!;
    if (output[name] && /^(?:png|gif|jpe?g|webp|svg|avif)$/.test(ext))
      el.src =
        "data:image/" +
        (ext === "svg" ? "svg+xml" : ext === "jpg" ? "jpeg" : ext) +
        ";base64," +
        output[name];
    el.removeAttribute("srcset");
    el.loading = "eager";
  }
  for (const el of doc.querySelectorAll("source,a")) {
    el.removeAttribute("srcset");
    el.removeAttribute("href");
  }
  return doc.documentElement.outerHTML;
}

export async function removeVersion(store: Store, key: string) {
  const task = await store.read("task-" + key);
  if (task && (task.value as { state?: string })?.state !== "published")
    throw Error("PUBLISH_PENDING");
  const row = await store.read(key);
  ensure(row);
  const chunks = (await store.list()).filter((name) =>
    name.startsWith("chunk-" + key + "-"),
  );
  await store.remove(key, row.revision);
  for (const name of chunks) {
    const item = await store.read(name);
    if (item) await store.remove(name, item.revision);
  }
  if (task) await store.remove("task-" + key, task.revision);
  const receipt = await store.read("live-" + key);
  if (receipt) await store.remove("live-" + key, receipt.revision);
}

export function verifyRollback(value: Build, current: Record<string, string>) {
  function scope(source: Record<string, string>) {
    const snapshot = JSON.parse(
      new TextDecoder().decode(decode(source["cms.json"])),
    );
    ensure(
      snapshot.siteId &&
        snapshot.origin &&
        Array.isArray(snapshot.domains) &&
        Array.isArray(snapshot.aliases),
      "INVALID_SNAPSHOT",
    );
    return JSON.stringify([
      snapshot.siteId,
      snapshot.origin,
      snapshot.domains.map((d: { origin: string }) => d.origin).sort(),
      snapshot.aliases.map((d: { host: string }) => d.host).sort(),
    ]);
  }
  ensure(scope(value.source) === scope(current), "SITE_MISMATCH");
  const metadata = JSON.parse(
    new TextDecoder().decode(decode(value.output["sitenera-version.json"])),
  );
  const previous = JSON.parse(
    new TextDecoder().decode(decode(value.source["cms.json"])),
  );
  const latest = JSON.parse(
    new TextDecoder().decode(decode(current["cms.json"])),
  );
  for (const { origin } of previous.domains) {
    const path = "_sites/" + new URL(origin).host + "/sitenera-version.json";
    ensure(
      value.output[path] &&
        JSON.parse(new TextDecoder().decode(decode(value.output[path])))
          .version === previous.version,
      "SNAPSHOT_MISMATCH",
    );
  }
  ensure(
    metadata.version === previous.version &&
      /^[0-9a-f]{64}$/.test(previous.version),
    "SNAPSHOT_MISMATCH",
  );
  return {
    artifactVersion: previous.version,
    cmsVersion: latest.version,
    pending: previous.version !== latest.version,
  };
}
