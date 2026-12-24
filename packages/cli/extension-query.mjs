import { report, reportText } from "./output.mjs";
import { queries } from './commands.mjs'
import fs from "node:fs";
import { dirname, join, resolve } from "node:path";
import { check, idPattern } from "../contracts/index.mjs";
import { resolveResource } from "../contracts/resources.mjs";
import { serverProviders } from "../services/providers.mjs";
import { filesystem, inside, json } from "../services/files.mjs";
import { userLanguage, matchSystemLanguage } from "../services/language.mjs";
import { sourceFile } from "./plugin.mjs";

function localized(name, language) {
  const locale = matchSystemLanguage(language).split("-")[0];
  return locale === "en" ? name : name.replace(/\.md$/, "." + locale + ".md");
}

export const studioGuides = ["workbench.md", "development.md", "skill.md"];

function studioGuide(name, language) {
  check(studioGuides.includes(name), "Unknown Studio guide");
  return fs.readFileSync(
    new URL("./guides/" + localized(name, language), import.meta.url),
    "utf8",
  );
}

export function readGuide(row, relative = "", language = "en") {
  const entry = row?.meta?.skill;
  check(
    row?.active &&
      !row.removed &&
      !row.pending &&
      !row.changed &&
      typeof entry === "string" &&
      /^skill\/(?:[\w-]+\/)*SKILL\.md$/.test(entry),
    "Skill unavailable",
  );
  check(
    !relative ||
      (relative.endsWith(".md") &&
        relative
          .split("/")
          .every((x) => /^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*$/u.test(x))),
    "Invalid guide",
  );
  const name = relative ? join(dirname(entry), relative) : entry;
  check(!relative || row.meta.resources?.includes(name), "Undeclared guide");
  const translated = localized(name, language);
  const root = row.path;
  const file = sourceFile(
    root,
    row.meta.resources?.includes(translated) ? translated : name,
  );
  check(
    inside(resolve(root, dirname(entry)), file) &&
      fs.statSync(file).size <= 512 * 1024,
    "Invalid guide",
  );
  return fs.readFileSync(file, "utf8");
}

export async function extensionQuery(
  args,
  opts,
  runtime,
  returnText = false,
  client,
) {
  const providers =
    client || args[0] !== "resolve"
      ? null
      : await serverProviders(runtime.productCatalog(), opts);
  try {
    const value = client
      ? await client.dispatch({ channel: "cli", query: args })
      : await queryRegistry(
          args,
          opts,
          runtime,
          providers && filesystem({ ...opts, filters: providers.filters }),
        );
    if (returnText) return value;
    if (args[0] === "skill") reportText(value, opts.json);
    else if (args[0] === "list" && !opts.json) {
      report("Extension list", value.map(row => ({
        extension: row.id + " " + (row.version ?? ""),
        title: row.title,
        status: row.changed ? "Modified" : row.pending ? "Approval required" : row.active ? "Active" : row.type === "collection" ? "Collection" : row.enabled === false ? "Disabled" : "Inactive",
        source: row.source,
        collection: row.collection,
      })));
    } else report("Extension " + args[0], value, opts.json);
  } finally {
    for (const provider of providers?.modules.values() ?? [])
      provider.dispose?.();
  }
}

export async function queryRegistry(
  args,
  opts,
  runtime,
  files,
  language = userLanguage(),
) {
  const [op, target] = args;
  check(
    args.length === (op === "list" ? 1 : 2) &&
      queries.includes(op),
    "Invalid extension query",
  );
  if (op === "skill") {
    check(typeof target === "string", "Invalid guide");
    const [id, ...parts] = target.split("/");
    check(idPattern.test(id) && parts.every(Boolean), "Invalid guide");
    if (id === "studio")
      return studioGuide(parts.join("/") || "workbench.md", language);
    const row = runtime
      .inspect((r) => r.type === "plugin" && r.id === id && !r.removed)
      .find((r) => r.id === id && !r.removed);
    return readGuide(row, parts.join("/"), language);
  }
  const rows = runtime.inspect((r) => r.type === "plugin" && !r.removed);
  if (op === "list" || op === "info") {
    const state = runtime.load()
    const list = rows
      .filter(row => !opts.localOnly || row.source !== "builtin" || Object.hasOwn(state.productState ?? {}, row.id))
      .filter((row) => op === "list" || row.id === target)
      .map((row) => ({
        id: row.id,
        active: !!row.active,
        source: row.source,
        enabled: row.enabled,
        pending: !!row.pending,
        changed: !!row.changed,
        packageName: row.packageName,
        collection: row.toolkit,
        version: row.version,
        title: row.meta?.title,
        description: row.meta?.description,
        skill: !!row.meta?.skill,
        externalOpen: !!row.meta?.externalOpen,
        provides: row.meta?.provides ?? [],
      }));
    for (const kit of Object.values(state.toolkits ?? {})) {
      if (op === 'list' || kit.id === target) list.push({ ...kit, manifest: undefined, type: 'collection' })
    }
    check(op === "list" || list.length === 1, "Unknown extension");
    return op === "list" ? list : list[0];
  }
  check(typeof target === "string", "INVALID_INPUT");
  if (op === "resolve" && target.startsWith("studio://")) {
    const { owner, uri } = resolveResource(
      rows.map((r) => ({ ...r.meta, active: r.active })),
      target,
      undefined,
      opts.protocols,
    );
    return { id: owner?.id ?? null, uri };
  }
  if (op === "resolve") {
    check(opts.root || target.startsWith("/"), "DIRECTORY_REQUIRED");
    const path = resolve(opts.root, target);
    const name = path.split("/").at(-1);
    const item = files
      .list(dirname(path))
      .find((x) => x.name === name && x.dir && !x.guarded && !x.blocked);
    check(item, "NOT_FOUND");
    const { identifyProject } = await import("../services/project-types.mjs");
    const choices = json(join(opts.home, "storage", "projects.json"), {});
    const result = identifyProject(
      rows
        .filter((x) => x.active)
        .map((x) => ({
          ...x.meta,
          active: true,
          contributions: x.meta.contributes?.slots,
        })),
      files,
      item,
      Object.hasOwn(choices, path) ? choices[path] : undefined,
    );
    check(result.projectType, "NOT_FOUND");
    return {
      id: result.projectType.split(":")[0],
      projectType: result.projectType,
      path,
    };
  }
}

// Only declared Markdown below the entry is addressable. Localized siblings
// are selected by readGuide, not separate navigation entries.
export function guideCatalog(rows, language) {
  const catalog = [{ id: "studio", paths: studioGuides.slice(1) }];
  for (const row of rows) {
    if (
      !row.meta?.skill ||
      row.type !== "plugin" ||
      row.id === "studio" ||
      !idPattern.test(row.id)
    )
      continue;
    try {
      const text = readGuide(row, "", language);
      const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1];
      const description = /^description:[ \t]*(.+)$/m
        .exec(header ?? "")?.[1]
        .trim();
      const prefix = dirname(row.meta.skill) + "/";
      const paths = (row.meta.resources ?? [])
        .filter(
          (name) =>
            name.startsWith(prefix) &&
            name.endsWith(".md") &&
            name !== row.meta.skill &&
            !/\.(?:zh|ja|de|ko)\.md$/.test(name),
        )
        .map((name) => name.slice(prefix.length))
        .sort();
      catalog.push({ id: row.id, paths, description });
    } catch {
      /* A broken or untrusted entry must not hide other guides. */
    }
  }
  return catalog;
}
