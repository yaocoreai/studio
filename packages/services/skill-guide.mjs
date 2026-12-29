import { join } from "node:path";
import { exists, hash } from "./files.mjs";
import { check, idPattern } from "../contracts/index.mjs";

const begin = "<!-- studio:begin -->";
const end = "<!-- studio:end -->";

function hasDiscoveryBlock(text) {
  const start = text.indexOf(begin);
  return (
    start >= 0 &&
    text.indexOf(end) > start &&
    start === text.lastIndexOf(begin) &&
    text.indexOf(end) === text.lastIndexOf(end)
  );
}

function block(newline, workbench, skills) {
  if (!workbench && !skills.size) return "";
  return [
    begin,
    ...(workbench
      ? [
          "Use local paths for files. For studio:// resources or managed projects, run `studio extension resolve <target> --json`.",
          "For project tools, editors and plugin development, read `studio extension skill studio/development.md`. Use project scope unless global scope is requested.",
          "Read `studio extension skill studio` for workbench commands. Discover capabilities with `studio extension list --skills --json`. Read only the relevant guide with `studio extension skill <id>` or `studio extension skill <id>/<guide>.md`.",
        ]
      : []),
    ...[...skills.values()].sort(),
    end,
  ].join(newline);
}

const path = "AGENTS.md";

function summary(id, description) {
  if (
    !idPattern.test(id) ||
    !description ||
    description.length > 200 ||
    /[<>\x60\p{C}\p{Zl}\p{Zp}]/u.test(description)
  )
    return;
  return "- " + description + " `studio extension skill " + id + "`";
}

function read(files, root) {
  const previous = exists(join(root, path)) ? files.read(path) : null;
  const body = previous?.text ?? "";
  check(
    !previous || hash(body) === previous.revision,
    "Cannot safely append to AGENTS.md. Check the file.",
  );
  const connected = hasDiscoveryBlock(body);
  check(
    connected || (!body.includes(begin) && !body.includes(end)),
    "Incomplete or duplicate Studio markers in AGENTS.md. Repair them manually.",
  );
  const actual = connected
    ? body.slice(body.indexOf(begin), body.indexOf(end) + end.length)
    : "";
  const skills = new Map();
  for (const line of actual.split(/\r?\n/)) {
    const match =
      /^- (.+) `studio extension skill ([a-z][a-z0-9-]{0,62})`$/.exec(line);
    if (match && summary(match[2], match[1]) === line)
      skills.set(match[2], line);
  }
  const workbench =
    connected &&
    (!skills.size || actual.includes("studio extension resolve <target>"));
  return {
    body,
    actual,
    skills,
    workbench,
    writable: !previous || previous.editableText,
    revision: previous?.revision,
  };
}

export function discoveryState(files, root, catalog = []) {
  let current;
  try {
    current = root && read(files, root);
  } catch {}
  const guides = catalog.map(({ id, paths, description }) => ({
    id,
    paths,
    description,
    selectable: id === "studio" || !!summary(id, description),
    enabled: id === "studio" ? !!current?.workbench : !!current?.skills.has(id),
  }));
  return { valid: !!current?.writable, actual: current?.actual ?? "", guides };
}

export function guideRevision(files, selected) {
  try {
    const guide = files.read(path);
    if (hasDiscoveryBlock(guide.text)) {
      const block = guide.text.slice(guide.text.indexOf(begin), guide.text.indexOf(end))
      for (const match of block.matchAll(/^- .+ `studio extension skill ([a-z][a-z0-9-]{0,62})`\r?$/gm)) selected?.add(match[1])
      return guide.revision
    }
  } catch {}
}

export function connectDiscovery(
  files,
  root,
  {
    dry = false,
    connect = true,
    revision,
    catalog,
    id = "studio",
    enabled = true,
    preview = false,
    token,
  } = {},
) {
  const current = read(files, root);
  const { body, actual, skills } = current;
  check(current.writable, "Cannot safely append to AGENTS.md. Check the file.");
  check(
    !revision || current.revision === revision,
    "AGENTS.md changed. Refresh settings.",
  );
  check(connect || actual, "Project discovery unavailable");
  if (catalog) {
    const descriptions = new Map(catalog.map(g => [g.id, g.description]))
    for (const key of skills.keys()) {
      const line = summary(key, descriptions.get(key))
      if (line) skills.set(key, line)
      else skills.delete(key)
    }
  }
  let workbench = current.workbench;
  if (connect) {
    if (id === "studio") workbench = enabled;
    else if (!enabled) skills.delete(id);
    else {
      const line = summary(id, catalog?.find((g) => g.id === id)?.description);
      check(line, "Skill unavailable");
      skills.set(id, line);
    }
  }
  const newline = body.includes("\r\n") ? "\r\n" : "\n";
  const index = block(newline, workbench, skills);
  const text = actual
    ? body.replace(
        !index && body.endsWith(actual + newline) ? actual + newline : actual,
        () => index,
      )
    : index
      ? (body && !body.endsWith("\n") ? body + newline : body) + index + newline
      : body;
  const digest = hash(
    JSON.stringify([root, current.revision, id, enabled, index]),
  );
  if (preview) return { text: index, token: digest };
  check(
    token === undefined || token === digest,
    "AGENTS.md changed. Refresh settings.",
  );
  if (text === body) return false;
  if (!dry) {
    files.save(
      { path, text, revision: current.revision },
      { requireUnchangedText: true },
    );
    check(files.read(path).text === text, "Cannot verify project discovery");
  }
  return true;
}
