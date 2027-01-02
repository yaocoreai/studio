import {resourceRouter} from '../services/resource-router.mjs'
import { report, reportText } from "./output.mjs";
import { queries } from './commands.mjs'
import fs from "node:fs";
import { dirname, join, resolve } from "node:path";
import { check, idPattern } from "../contracts/index.mjs";
import { discoverResource } from "../services/resource-discovery.mjs";
import { serverProviders } from "../services/providers.mjs";
import { inside } from "../services/files.mjs";
import { userLanguage, matchSystemLanguage } from "../services/language.mjs";
import { sourceFile } from "./plugin.mjs";

function guideNames(name, language) {
  try {
    const locale = new Intl.Locale(language.replaceAll('_', '-'))
    const tags = [locale.baseName, locale.language]
    if (locale.language === 'zh' && locale.maximize().script !== 'Hans') tags.pop()
    return [...new Set(tags)].filter(tag => tag !== 'en')
      .map(tag => name.replace(/\.md$/, '.' + tag + '.md'))
  } catch {
    return []
  }
}

function localized(name, language) {
  const available = name === "custom-formats.md" ? ["en", "zh-CN"] : undefined;
  const locale = matchSystemLanguage(language, available).split("-")[0];
  return locale === "en" ? name : name.replace(/\.md$/, "." + locale + ".md");
}

export const studioGuides = ["workbench.md", "development.md", "skill.md", "custom-formats.md"];

function studioGuide(name, language) {
  check(studioGuides.includes(name), "Unknown Studio guide");
  return fs.readFileSync(
    new URL("./guides/" + localized(name, language), import.meta.url),
    "utf8",
  );
}

function guideFile(row, relative, language) {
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
  const translated = guideNames(name, language).find(file => row.meta.resources?.includes(file));
  const root = row.path;
  const file = sourceFile(
    root,
    translated ?? name,
  );
  check(
    inside(resolve(root, dirname(entry)), file) &&
      fs.statSync(file).size <= 512 * 1024,
    "Invalid guide",
  );
  return file
}

export function readGuide(row, relative = '', language = 'en') {
  return fs.readFileSync(guideFile(row, relative, language), 'utf8')
}

const summaries = new Map()
function guideSummary(row, language) {
  const file = guideFile(row, '', language)
  const stat = fs.statSync(file, { bigint: true })
  const stamp = [row.hash, stat.ino, stat.size, stat.ctimeNs].join(':')
  const cached = summaries.get(file)
  if (cached?.stamp === stamp) return cached.description
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  try {
    const buf = Buffer.allocUnsafe(Math.min(Number(stat.size), 8192))
    const head = buf.toString('utf8', 0, fs.readSync(fd, buf))
    const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(head)?.[1]
    const line = /^description:[ \t]*(.+)$/m.exec(header ?? '')?.[1].trim()
    const description = line && line.length <= 200 && !/[<>`\p{C}\p{Zl}\p{Zp}]/u.test(line) ? line : undefined
    if (summaries.size >= 512) summaries.delete(summaries.keys().next().value)
    summaries.set(file, { stamp, description })
    return description
  } finally {
    fs.closeSync(fd)
  }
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
          providers && resourceRouter(providers,opts,false).files,
        );
    if (returnText) return value;
    if (args[0] === "skill") reportText(value, opts.json);
    else if (args[0] === 'list' && args[1] === '--skills' && !opts.json) report('Extension guides', value)
    else if (args[0] === "list" && !opts.json) {
      report("Extension list", value.map(row => ({
        extension: row.id + " " + (row.version ?? ""),
        title: row.title,
        status: row.changed ? "Modified" : row.pending ? "Approval required" : row.active ? "Active" : row.type === "collection" ? "Collection" : row.enabled === false ? "Disabled" : "Inactive",
        source: row.source,
        repository: row.repository, tag: row.tag, asset: row.asset,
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
  language,
) {
  const [op, target] = args;
  const compact = op === 'list' && target === '--skills'
  check(
    args.length === (op === "list" && !compact ? 1 : 2) &&
      queries.includes(op),
    "Invalid extension query",
  );
  if (op === "skill") {
    check(typeof target === "string", "Invalid guide");
    const [id, ...parts] = target.split("/");
    check(idPattern.test(id) && parts.every(Boolean), "Invalid guide");
    if (id === "studio")
      return studioGuide(parts.join("/") || "workbench.md", language ?? userLanguage());
  }
  const rows = runtime.inspect((r) => r.type === "plugin" && !r.removed);
  if (op === 'skill' || compact) {
    language ??= userLanguage(rows.flatMap(row => row.active
      ? (row.meta?.contributes?.slots ?? []).filter(slot => slot.slot === 'ui.languages').map(slot => slot.id)
      : []))
  }
  if (op === 'skill') {
    const [id, ...parts] = target.split('/')
    return readGuide(rows.find(row => row.id === id), parts.join('/'), language)
  }
  if (op === "list" || op === "info") {
    const state = runtime.load()
    if (compact) return guideCatalog(rows.filter(row => !opts.localOnly || row.source !== 'builtin' ||
      Object.hasOwn(state.productState ?? {}, row.id)), language)
      .filter(row => row.id !== 'studio').map(({id, description}) => ({ id, description }))
    const list = rows
      .filter(row => !opts.localOnly || row.source !== "builtin" || Object.hasOwn(state.productState ?? {}, row.id))
      .filter((row) => op === "list" || row.id === target)
      .map((row) => ({
        id: row.id,
        active: !!row.active,
        source: row.source,
        repository: row.repository, tag: row.tag, asset: row.asset,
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
  return discoverResource(target, rows, files, opts)

}

// A readable guide alone does not opt an extension into project instructions.
export function proactiveCatalog(rows, language) {
  return guideCatalog(rows.filter(row => row.meta?.proactiveSkill === true), language)
}

export function guidePaths(meta) {
  const prefix = dirname(meta.skill) + "/"
  const declared = new Set([meta.skill, ...(meta.resources ?? [])])
  return (meta.resources ?? [])
    .filter(name => {
      if (!name.startsWith(prefix) || !name.endsWith('.md') || name === meta.skill) return false
      const suffix = /\.([a-z]{2,3}(?:-[a-zA-Z0-9]{1,8})*)\.md$/.exec(name)
      return !suffix || !declared.has(name.slice(0, -suffix[0].length) + '.md')
    })
    .map(name => name.slice(prefix.length))
    .sort()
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
      const description = guideSummary(row, language)
      const paths = guidePaths(row.meta)
      catalog.push({ id: row.id, paths, description });
    } catch {
      /* A broken or untrusted entry must not hide other guides. */
    }
  }
  return catalog;
}
