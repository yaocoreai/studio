import { projectModel } from "@sitenera/studio-runtime/project";
import type { ServiceClient } from "@sitenera/sdk/service";
import { strToU8, unzipSync, zipSync } from "fflate";
import { encode, decode, hash } from "./delivery";
export type Version = {
  version: number;
  digest: string;
  createdAt: string;
  parts: number;
  format: number;
};
function check(value: unknown): asserts value {
  if (!value) throw Error("INVALID_ARCHIVE");
}
export function unpack(bytes: Uint8Array) {
  let size = 0;
  const seen = new Set<string>();
  return unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      const key = name.normalize().toLowerCase();
      check(
        !seen.has(key) &&
          seen.size < 20000 &&
          (size += originalSize) <= 128 * 1024 * 1024,
      );
      seen.add(key);
      check(
        !/[\\:\x00-\x1f]/.test(name) &&
          !name
            .replace(/\/$/, "")
            .split("/")
            .some(
              (x) =>
                !x ||
                [".", "..", "__proto__", "constructor", "prototype"].includes(
                  x,
                ),
            ),
      );
      return !name.endsWith("/");
    },
  });
}
const zip = (files: Record<string, Uint8Array>) =>
  zipSync(files, { level: 1, mtime: new Date(2001, 0, 1) });
const read = (data: Uint8Array) =>
  JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
async function portable(bytes: Uint8Array, restore: boolean) {
  const raw = unpack(bytes);
  const config = projectModel(read(raw["project.json"]));
  check(
    config.version === 2 &&
      config.mode === "static" &&
      typeof config.theme === "string" &&
      /^[\w-]+$/.test(config.theme),
  );
  const files: Record<string, Uint8Array> = {
    "project.json": strToU8(
      JSON.stringify({ version: 2, mode: "static", theme: config.theme }),
    ),
  };
  for (const name of Object.keys(raw).sort()) {
    if (
      !/^(?:site\.json|manifest\.json|package(?:-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|(?:pages|data|themes|resources\/local|forms|seo|locales)\/.+)$/.test(
        name,
      ) ||
      /(^|\/)(?:\.|credentials(?:\.|$)|node_modules\/|dist\/|coverage\/)|\.(?:pem|key|p12)$/i.test(
        name,
      )
    )
      continue;
    files[name] = raw[name];
  }
  check(
    read(files["site.json"]) &&
      read(files["manifest.json"]) &&
      Object.keys(files).some((k) =>
        k.startsWith("themes/" + config.theme + "/"),
      ),
  );
  const inventory = [];
  for (const [key, data] of Object.entries(files))
    inventory.push([key, data.length, await hash(encode(data))]);
  if (restore) {
    check(
      JSON.stringify(read(raw["inventory.json"])) === JSON.stringify(inventory),
    );
    files[".studio-package.json"] = strToU8(
      JSON.stringify({
        format: "studio-project",
        version: 1,
        extension: ".sitenera",
        plugin: "sitenera",
        entry: "project.json",
      }),
    );
    for (const key of ["pages/", "data/", "resources/local/"])
      files[key] = new Uint8Array();
  } else files["inventory.json"] = strToU8(JSON.stringify(inventory));
  return zip(
    restore
      ? { ".studio-package.json": files[".studio-package.json"], ...files }
      : files,
  );
}
export async function upload(
  client: ServiceClient,
  blob: Blob,
  expectedVersion: number,
) {
  const bytes = await portable(new Uint8Array(await blob.arrayBuffer()), false);
  const hashes: string[] = [];
  const chunk = 96 * 1024;
  check(bytes.length <= chunk * 1024);
  for (let i = 0; i < bytes.length; i += chunk) {
    const data = encode(bytes.subarray(i, i + chunk)),
      digest = await hash(data);
    check(
      (
        await client.request<{ hash: string }>("site.backup-part", {
          data,
          hash: digest,
        })
      ).hash === digest,
    );
    hashes.push(digest);
  }
  const entry = await client.request<Version>("site.backup-commit", {
    expectedVersion,
    hashes,
  });
  check(entry.digest === (await hash(hashes.join(","))));
  return entry;
}
export async function download(client: ServiceClient, entry: Version) {
  check(
    entry.format === 1 &&
      Number.isInteger(entry.parts) &&
      entry.parts > 0 &&
      entry.parts <= 1024,
  );
  const hashes: string[] = [],
    chunks: BlobPart[] = [];
  for (let index = 0; index < entry.parts; index++) {
    const r = await client.request<{ hash: string; data: string }>(
      "site.backup-read",
      { version: entry.version, index },
    );
    check(r.data.length <= 131072 && (await hash(r.data)) === r.hash);
    chunks.push(decode(r.data));
    hashes.push(r.hash);
  }
  check((await hash(hashes.join(","))) === entry.digest);
  return new Blob([
    new Uint8Array(
      await portable(
        new Uint8Array(await new Blob(chunks).arrayBuffer()),
        true,
      ),
    ),
  ]);
}

export async function differences(local: Blob, remote: Blob) {
  const inventory = async (blob: Blob) => {
    const files = unpack(
      await portable(new Uint8Array(await blob.arrayBuffer()), false),
    );
    return new Map<string, string>(
      (read(files["inventory.json"]) as [string, number, string][]).map(
        ([path, , digest]) => [path, digest],
      ),
    );
  };
  const a = await inventory(local),
    b = await inventory(remote);
  return [...new Set([...a.keys(), ...b.keys()])]
    .sort()
    .filter((key) => a.get(key) !== b.get(key))
    .map((key) => (!b.has(key) ? "+ " : !a.has(key) ? "− " : "~ ") + key);
}

export async function collect(c: ServiceClient) {
  let after = "",
    total = 0;
  for (;;) {
    const result = await c.request<{ after: string; reclaimed: number }>(
      "site.backup-collect",
      after ? { after } : {},
    );
    total += result.reclaimed;
    if (!result.after) return total;
    check(result.after > after);
    after = result.after;
  }
}
export async function attachment(c: ServiceClient, id: string) {
  const chunks: BlobPart[] = [];
  let offset = 0;
  let revision: string | undefined, total: number | undefined;
  for (;;) {
    const part = await c.request<{
      offset: number;
      data: string;
      done: boolean;
      revision: string;
      total: number;
    }>("survey-submission.attachment", { id, offset });
    revision ??= part.revision;
    total ??= part.total;
    check(
      typeof revision === "string" &&
        revision.length > 0 &&
        Number.isSafeInteger(total) &&
        total >= 0 &&
        total <= 33554432 &&
        revision === part.revision &&
        total === part.total,
    );
    const bytes = decode(part.data);
    check(
      part.offset === offset &&
        bytes.length <= 98304 &&
        (bytes.length === 98304 || part.done),
    );
    offset += bytes.length;
    check(offset <= total && part.done === (offset === total));
    chunks.push(bytes);
    if (part.done) return new Blob(chunks);
  }
}
