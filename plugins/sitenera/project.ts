import { projectModel } from "@sitenera/studio-runtime/project";
import {
  describeManifest,
  resolveProject,
  type ProjectSource,
  type Property,
} from "@sitenera/sdk";
import type { projectFiles } from "@studio/sdk/react";
type Files = ReturnType<typeof projectFiles>;
type Snapshot = {
  text: string;
  revision: string;
  editableText: boolean;
  protectedFields?: boolean;
};
type Row = Record<string, unknown>;
export type Target = {
  module: string;
  group: string;
  id: string;
  scope: string;
  path: string;
  fields: Property[];
  index?: number;
  locale?: string;
  json?: boolean;
};
function key(value: string) {
  if (typeof value !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value))
    throw Error("Invalid project key");
  return value;
}
export async function load(
  files: Files,
  signal?: AbortSignal,
  change?: { path: string; revision: string; text: string },
) {
  const docs = new Map<string, Snapshot>();
  async function read(path: string) {
    const doc: Snapshot = await files.read(path, signal);
    if (doc.protectedFields) throw Error("Protected content: " + path);
    docs.set(path, doc);
    if (change?.path === path && change.revision !== doc.revision)
      throw Error("STALE_REVISION");
    try {
      return JSON.parse(change?.path === path ? change.text : doc.text);
    } catch {
      throw Error("Invalid JSON: " + path);
    }
  }
  const project = projectModel(await read("project.json"));
  if (project.version !== 2 || project.mode !== "static")
    throw Error("INVALID_CONFIGURATION");
  const site = await read("site.json");
  const manifest = describeManifest(await read("manifest.json"));
  const languages: string[] = site.locales.map(key);
  languages.sort(
    (a, b) =>
      Number(b === site.defaultLocale) - Number(a === site.defaultLocale),
  );
  const targets: Target[] = [];
  const records: ProjectSource["records"] = [];
  const data: Row = Object.create(null);
  const settings = await read(
    "themes/" + key(project.theme) + "/settings.json",
  );
  for (const m of Object.values(manifest.modules)) {
    const group = m.name || m.key;
    const fields = m.entryProperties;
    if (m.kind === "page") {
      const dir = "pages/" + m.key;
      for (const item of await files.list(dir, signal)) {
        if (!item.dir) continue;
        const id = key(item.name),
          base = dir + "/" + id + "/";
        const entry = await read(base + "entry.json"),
          page = await read(base + "page.json");
        const locales: ProjectSource["records"][number]["locales"] = {};
        for (const lang of languages) {
          const path = base + "locales/" + lang + ".json";
          locales[lang] = await read(path);
          targets.push({
            module: m.key,
            group,
            id,
            scope: lang,
            path,
            fields: [
              ...fields.filter((f) => f.locale),
              {
                key: "status",
                type: "select",
                options: ["published", "draft"],
              },
              { key: "seo", type: "object" },
            ],
          });
        }
        if (fields.some((f) => !f.locale))
          targets.push({
            module: m.key,
            group,
            id,
            path: base + "entry.json",
            scope: "",
            fields: fields.filter((f) => !f.locale),
          });
        targets.push({
          module: m.key,
          group,
          id,
          scope: "page.json",
          path: base + "page.json",
          fields: [
            { key: "path", type: "text", required: true },
            { key: "slots", type: "object" },
          ],
        });
        records.push({ module: m.key, id, entry, page, locales });
      }
    } else {
      const path = "data/" + m.key + ".json";
      const raw = await read(path);
      data[m.key] = raw;
      if (m.shape === "json") {
        targets.push({
          module: m.key,
          path,
          group,
          id: m.key,
          scope: "",
          fields: [],
          json: true,
        });
        continue;
      }
      const rows = m.shape === "collection" ? raw : [raw];
      for (const [i, row] of rows.entries()) {
        const common = {
          module: m.key,
          path,
          group,
          id: m.shape === "collection" ? key(row.id) : m.key,
          index: m.shape === "collection" ? i : undefined,
        };
        for (const scope of ["", ...languages]) {
          const subset = fields.filter((f) => !!f.locale === !!scope);
          if (subset.length)
            targets.push({
              ...common,
              scope,
              locale: scope || undefined,
              fields: subset,
            });
        }
      }
    }
  }
  const resolved = resolveProject({
    project,
    site,
    manifest,
    data,
    records,
    settings,
  });
  targets.push(
    {
      module: "$site",
      group: "Site",
      id: "site",
      scope: "",
      path: "site.json",
      fields: [
        { key: "title", type: "text", required: true },
        { key: "origin", type: "text", required: true },
        ...["defaultLocale"].map((key) => ({
          key,
          type: "select" as const,
          options: languages,
        })),
      ],
    },
    {
      module: "$seo",
      group: "SEO",
      id: "seo",
      scope: "",
      path: "site.json",
      fields: [
        { key: "seo", type: "object" },
        { key: "robotsTxt", type: "textarea" },
      ],
    },
    ...["manifest.json", "themes/" + project.theme + "/settings.json"].map(
      (path, i) => ({
        module: i ? "$settings" : "$manifest",
        group: i ? "Settings" : "Manifest",
        id: i ? "settings" : "manifest",
        scope: "",
        path,
        fields: [],
        json: true,
      }),
    ),
  );

  const themes = (await files.list("themes", signal)).filter(
    (x) => x.dir && !x.blocked && !x.guarded && /^[a-z0-9-]+$/.test(x.name),
  );
  const assets = (await files.list("resources/local", signal)).filter(
    (x) => !x.dir && !x.blocked && !x.guarded,
  );
  return {
    docs,
    assetList: assets.map((a) => a.name),
    themeList: themes.map((t) => t.name),
    resolved,
    routes: resolved.routes,
    targets,
    title: String(site.title),
    origin: String(site.origin),
    theme: String(project.theme),
    themes: themes.length,
    assets: assets.length,
    pages: records.length,
    modules: Object.keys(manifest.modules).length,
  };
}
export type Workspace = Awaited<ReturnType<typeof load>>;
function rowOf(raw: any, t: Target) {
  const row = t.index === undefined ? raw : raw[t.index];
  if (t.locale) return ((row.locales ??= {})[t.locale] ??= {});
  return row;
}
export function values(doc: Snapshot, t: Target): Row {
  const raw = JSON.parse(doc.text);
  return t.json ? { json: JSON.stringify(raw, null, 2) } : rowOf(raw, t);
}
export async function save(files: Files, w: Workspace, t: Target, patch: Row) {
  const doc = w.docs.get(t.path)!;
  if (
    !w.targets.includes(t) ||
    !doc.editableText ||
    !doc.revision ||
    doc.protectedFields
  )
    throw Error("READ_ONLY");
  const raw = JSON.parse(doc.text);
  if (!t.json) {
    const row = rowOf(raw, t);
    if (t.path.includes("/locales/") && typeof patch.slots === "string")
      row.slots = JSON.parse(patch.slots);
    for (const field of t.fields)
      if (Object.hasOwn(patch, field.key)) {
        const value = patch[field.key];
        if (isStructured(field.type, row[field.key]))
          row[field.key] = JSON.parse(String(value));
        else row[field.key] = value;
      }
  }
  const text =
    JSON.stringify(t.json ? JSON.parse(String(patch.json)) : raw, null, 2) +
    "\n";
  const check = await load(files, undefined, {
    path: t.path,
    revision: doc.revision,
    text,
  });
  if (
    !check.targets.some(
      (x) =>
        x.module === t.module &&
        x.path === t.path &&
        x.id === t.id &&
        x.scope === t.scope,
    ) ||
    check.docs.get("manifest.json")?.revision !==
      w.docs.get("manifest.json")?.revision
  )
    throw Error("STALE_REVISION");
  await files.save(t.path, text, doc.revision);
}

export function isStructured(type: string, value: unknown) {
  return (
    ["object", "list", "json", "modules"].includes(type) ||
    typeof value === "object"
  );
}
export function locate(w: Workspace, fragment: string) {
  const [area, group, id, extra] = fragment.split("/");
  if (extra !== undefined) return;
  if (area === "general" && ["site", "manifest", "seo"].includes(group) && !id)
    return w.targets.find((t) => t.module === "$" + group);
  if (area === "themes" && group === w.theme && id === "settings")
    return w.targets.find((t) => t.module === "$settings");
  if (area === "pages" && id)
    return w.targets.find(
      (t) => t.path.startsWith("pages/") && t.module === group && t.id === id,
    );
  if (area === "data" && group && !id) {
    const rows = w.targets.filter(
      (t) => t.module === group && t.path.startsWith("data/"),
    );
    if (rows.length && rows.every((t) => t.id === rows[0].id)) return rows[0];
  }
}
