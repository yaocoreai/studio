# Developing custom file and directory formats

Use the same .xxx suffix for a file and a directory. Learn to parse, edit, save and handle revision conflicts. Adapt the complete example below without replacing existing project manifests or data.

Desktop Studio includes Node.js, React, React DOM, TypeScript, esbuild and SDK declarations. No system Node.js check is needed there. The npm edition installs build tools only on request. Check `studio extension toolchain --dry-run --json`. If the status is `missing`, run `studio extension toolchain` once from a trusted directory. This downloads pinned tools from your configured npm registry into a shared user cache without modifying the project. Existing project dependencies take precedence. Install extra libraries locally.

For the npm edition, check `node --version` and `npm --version` before starting Studio. For an on-demand standalone build, check them before preparing missing tools. If either command is missing or Node.js is older than 24, we recommend installing [Node.js 24 or later with npm](https://nodejs.org/). Reopen the terminal and repeat both checks. If detection still fails, check PATH.

Create a temporary lab in a macOS or Linux terminal and review the source before building.

```sh
LAB=$(mktemp -d) && (
set -eC
mkdir -p "$LAB/lab/format-reader/languages" "$LAB/lab/Trip.xxx"
cd "$LAB/lab"
cat > package.json <<'STUDIO_FILE'
{
  "private": true,
  "studio": {
    "plugins": [
      "./format-reader"
    ]
  }
}
STUDIO_FILE
cat > format-reader/package.json <<'STUDIO_FILE'
{
  "name": "studio-example-format-reader",
  "private": true,
  "version": "1.0.0",
  "studio": {
    "id": "format-reader",
    "title": "Format reader",
    "type": "plugin",
    "apiVersion": 1,
    "entry": "index.tsx",
    "viewBundle": "view.js",
    "permissions": [
      "read",
      "write"
    ],
    "services": [
      "read",
      "save"
    ],
    "contributes": {
      "slots": [
        {
          "slot": "resource.views",
          "id": "packing-list",
          "title": "Packing list",
          "render": true,
          "match": {
            "dir": false,
            "extensions": [
              ".xxx"
            ]
          }
        },
        {
          "slot": "project.types",
          "id": "trip",
          "match": {
            "dir": true,
            "extensions": [
              ".xxx"
            ]
          }
        },
        {
          "slot": "resource.views",
          "id": "trip",
          "title": "Trip",
          "render": true,
          "match": {
            "dir": true,
            "extensions": [
              ".xxx"
            ]
          }
        }
      ]
    }
  },
  "devDependencies": {
    "esbuild": "0.28.2",
    "react": "19.3.1",
    "react-dom": "19.3.1"
  }
}
STUDIO_FILE
cat > format-reader/index.tsx <<'STUDIO_FILE'
import { useState, useEffect } from "react";
import { Button, Textarea } from "@studio/ui";
import type { ProjectText } from "@studio/sdk/react";

import {
  definePlugin,
  projectFiles,
  useData,
  useStudio,
  type Item,
} from "@studio/sdk/react";
import { studio as manifest } from "./package.json";

import translations from "./languages/messages.json";

const messages: Record<string, string> = translations.messages;
const labels: Record<string, string[]> = translations.labels;

function parseList(text: string) {
  const [title, ...lines] = text.split(/\r?\n/).map((line) => line.trim());
  const entries = lines.filter(Boolean);
  if (!title || !entries.length) throw Error("Invalid list");
  return { title, entries };
}

function parseTrip(index: string, body: string) {
  const title = JSON.parse(index.replace(/^\uFEFF/, ""))?.title;
  if (typeof title !== "string" || !title.trim() || !body.trim())
    throw Error("Invalid trip");
  return { title: title.trim(), body };
}

type Props = { item: Item };

function Failure({ item }: Props) {
  const language = useStudio().config.language?.split("-")[0];
  return (
    <p role="alert" data-studio-check="failed">
      {messages[language ?? "en"] ?? messages.en} · {item.name}
    </p>
  );
}

type Source = {
  name: string;
  read: (signal?: AbortSignal) => Promise<ProjectText>;
  save: (
    text: string,
    revision: string,
  ) => Promise<{ text?: string; revision: string }>;
};
type Draft = Source & {
  base: ProjectText;
  text: string;
  conflict?: ProjectText;
  status?: string;
};
function Editor({ item, initial }: { item: Item; initial: Draft[] }) {
  const studio = useStudio();
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [save, saved, invalid, failed, conflict, accept, readonly] =
    labels[studio.config.language?.split("-")[0] ?? "en"] ?? labels.en;
  const dirty = busy || rows.some((r) => r.text !== r.base.text || r.conflict);
  useEffect(() => {
    studio.set("dirty:" + item.path, dirty);
  }, [dirty, item.path]);
  useEffect(
    () => () => {
      studio.set("dirty:" + item.path, false);
    },
    [item.path],
  );
  function patch(index: number, changes: Partial<Draft>) {
    setRows((current) =>
      current.map((row, i) => (i === index ? { ...row, ...changes } : row)),
    );
  }
  function writable(doc: ProjectText) {
    return (
      !studio.readonly &&
      !item.readOnly &&
      !item.guarded &&
      !item.blocked &&
      doc.editableText &&
      !!doc.revision
    );
  }
  async function commit(i: number) {
    const row = rows[i];
    if (busy || row.conflict || !writable(row.base)) return;
    setBusy(true);
    patch(i, { status: "" });
    try {
      const result = await row.save(row.text, row.base.revision);
      const text = result.text ?? row.text;
      patch(i, {
        base: { ...row.base, text, revision: result.revision },
        text,
        status: saved,
      });
    } catch {
      try {
        const current = await row.read();
        if (current.revision !== row.base.revision) {
          patch(i, { conflict: current });
          return;
        }
      } catch {
        // A failed read cannot establish a new revision.
      }
      patch(i, { status: failed });
    } finally {
      setBusy(false);
    }
  }
  let preview;
  try {
    if (item.dir) {
      const trip = parseTrip(rows[0].text, rows[1].text);
      preview = (
        <>
          <h1>{trip.title}</h1>
          <p style={{ whiteSpace: "pre-wrap" }}>{trip.body}</p>
        </>
      );
    } else {
      const list = parseList(rows[0].text);
      preview = (
        <>
          <h1>{list.title}</h1>
          <ul>
            {list.entries.map((entry, i) => (
              <li key={i}>{entry}</li>
            ))}
          </ul>
        </>
      );
    }
  } catch {
    preview = null;
  }
  return (
    <article
      style={{
        height: "100%",
        overflow: "auto",
        padding: 16,
        overflowWrap: "anywhere",
      }}
    >
      {preview ?? <p role="alert">{invalid}</p>}
      {rows.map((row, i) => {
        const editable =
          writable(row.base) && (!row.conflict || writable(row.conflict));
        return (
          <section
            key={row.name}
            style={{ display: "grid", gap: 8, marginBottom: 16 }}
          >
            <strong>{row.name}</strong>
            <Textarea
              aria-label={row.name}
              style={{ minHeight: 100 }}
              readOnly={busy || !editable}
              value={row.text}
              onChange={(e) => patch(i, { text: e.target.value, status: "" })}
            />
            {row.conflict && (
              <>
                <div role="alert">{conflict}</div>
                <pre style={{ whiteSpace: "pre-wrap" }}>
                  {row.conflict.text}
                </pre>
                {editable && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      patch(i, { base: row.conflict, conflict: undefined })
                    }
                  >
                    {accept}
                  </Button>
                )}
              </>
            )}
            {editable ? (
              <Button
                variant="primary"
                disabled={
                  busy ||
                  !preview ||
                  !!row.conflict ||
                  row.text === row.base.text
                }
                onClick={() => commit(i)}
              >
                {save} · {row.name}
              </Button>
            ) : (
              <small>{readonly}</small>
            )}
            {row.status && <span role="status">{row.status}</span>}
          </section>
        );
      })}
    </article>
  );
}

function Load({ item, sources }: Props & { sources: Source[] }) {
  const { data, error } = useData(
    async (signal) => {
      const rows: Draft[] = [];
      for (const source of sources) {
        const base = await source.read(signal);
        rows.push({ ...source, base, text: base.text });
      }
      if (item.dir) parseTrip(rows[0].text, rows[1].text);
      else parseList(rows[0].text);
      return rows;
    },
    [item.path],
  );
  if (error) return <Failure item={item} />;
  return data ? <Editor key={item.path} item={item} initial={data} /> : null;
}

function PackingList({ item }: Props) {
  const studio = useStudio();
  const source: Source = {
    name: item.name,
    async read(signal) {
      const file = await studio.api("read", { path: item.path }, signal);
      if (file.preview || typeof file.text !== "string")
        throw Error("Incomplete file");
      return file;
    },
    save: (text, revision) =>
      studio.api("save", { path: item.path, text, revision, returnRead: true }),
  };
  return <Load key={item.path} item={item} sources={[source]} />;
}

function Trip({ item }: Props) {
  const files = projectFiles(useStudio(), item.path);
  const sources: Source[] = ["index.json", "body.txt"].map((name) => ({
    name,
    read: (signal) => files.read(name, signal),
    save: (text, revision) => files.save(name, text, revision),
  }));
  return <Load key={item.path} item={item} sources={sources} />;
}

export default definePlugin(
  manifest.contributes.slots.map((row) =>
    row.slot === "resource.views"
      ? { ...row, view: row.id === "packing-list" ? PackingList : Trip }
      : row,
  ),
);
STUDIO_FILE
cat > format-reader/languages/messages.json <<'STUDIO_FILE'
{
  "messages": {
    "en": "Cannot read or parse",
    "zh": "无法读取或解析",
    "de": "Lesen oder Verarbeiten fehlgeschlagen",
    "ja": "読み込みまたは解析に失敗しました",
    "ko": "읽기 또는 구문 분석 실패"
  },
  "labels": {
    "en": [
      "Save",
      "Saved",
      "Invalid format",
      "Save failed. Draft retained.",
      "Version conflict. Compare the current file below with your draft.",
      "Use this revision and keep draft",
      "Read only"
    ],
    "zh": [
      "保存",
      "已保存",
      "格式无效",
      "保存失败，草稿已保留。",
      "版本冲突。请将下方当前文件与草稿对照。",
      "以此版本为基准，保留草稿",
      "只读"
    ],
    "de": [
      "Speichern",
      "Gespeichert",
      "Ungültiges Format",
      "Speichern fehlgeschlagen. Entwurf behalten.",
      "Versionskonflikt. Aktuelle Datei unten mit dem Entwurf vergleichen.",
      "Diese Version als Basis nutzen und Entwurf behalten",
      "Schreibgeschützt"
    ],
    "ja": [
      "保存",
      "保存済み",
      "形式が無効です",
      "保存に失敗しました。下書きを保持しました。",
      "バージョン競合。下の現在のファイルと下書きを比較してください。",
      "この版を基準にして下書きを保持",
      "読み取り専用"
    ],
    "ko": [
      "저장",
      "저장됨",
      "잘못된 형식",
      "저장 실패. 초안을 유지했습니다.",
      "버전 충돌. 아래 현재 파일과 초안을 비교하세요.",
      "이 버전을 기준으로 초안 유지",
      "읽기 전용"
    ]
  }
}
STUDIO_FILE
cat > Pack.xxx <<'STUDIO_FILE'
Day hike
Water
Map
STUDIO_FILE
cat > Trip.xxx/index.json <<'STUDIO_FILE'
{"title":"Ridge trail"}
STUDIO_FILE
cat > Trip.xxx/body.txt <<'STUDIO_FILE'
Meet at the north gate.
STUDIO_FILE
) && cd "$LAB/lab"
```

Continue only after setup succeeds and you enter the new lab directory. Run the remaining commands there.

```sh
studio extension build ./format-reader
studio extension deploy ./format-reader --local --dry-run
```

Expect `read` and `write` permissions and the `read` and `save` services. If you deployed the earlier example, review the new write permission and redeploy. Once you trust the source and dependencies, deploy and follow the local authorization prompts. Launch from the `lab` directory containing the project manifest. Studio finds the plugin source through `studio.plugins` there.

```sh
studio extension deploy ./format-reader --local --yes
studio extension resolve Pack.xxx --json
studio extension resolve Trip.xxx --json
studio . --open
```

Both queries should return `format-reader` as the `id`. The directory also reports `format-reader:trip` as its `projectType`. Open each resource in Explorer and compare the results below.

## File parser

Look at the first contribution in the manifest. A file needs only a `resource.views` entry with `dir` set to `false`.

```json
{"slot":"resource.views","id":"packing-list","title":"Packing list","render":true,"match":{"dir":false,"extensions":[".xxx"]}}
```

Save the list as UTF-8. Line one is the title. Each subsequent nonblank line names one item. Include at least one item.

```text
Day hike
Water
Map
```

Find `PackingList` in the entry point. It reads full text with `studio.api('read', { path: item.path }, signal)`, rejects partial previews and calls the function below. Expect the heading **Day hike** and two list items, **Water** and **Map**.

```ts
function parseList(text: string) {
  const [title, ...lines] = text.split(/\r?\n/).map((line) => line.trim());
  const entries = lines.filter(Boolean);
  if (!title || !entries.length) throw Error("Invalid list");
  return { title, entries };
}
```

To support another line format, change the splitting and validation in `parseList`, then render the returned fields in the component. Entries display as text. HTML in the file cannot execute.

## Directory parser

A directory uses two contributions. `project.types` recognizes the folder as a project and `resource.views` supplies the view to open. Both match directories. This example opens existing projects, so it needs no `project.templates` entry.

```json
[
  {"slot":"project.types","id":"trip","match":{"dir":true,"extensions":[".xxx"]}},
  {"slot":"resource.views","id":"trip","title":"Trip","render":true,"match":{"dir":true,"extensions":[".xxx"]}}
]
```

The index stores the title as `{"title":"Ridge trail"}`. The body contains plain text. Expect the heading **Ridge trail** and the sentence **Meet at the north gate.** The view preserves line breaks.

`Trip` scopes reads to the current directory with `projectFiles(studio, item.path)`. It calls `files.read('index.json', signal)` and then `files.read('body.txt', signal)`. Fixed names prevent the index from selecting arbitrary paths. Parsing starts after both reads succeed.

```ts
function parseTrip(index: string, body: string) {
  const title = JSON.parse(index.replace(/^\uFEFF/, ""))?.title;
  if (typeof title !== "string" || !title.trim() || !body.trim())
    throw Error("Invalid trip");
  return { title: title.trim(), body };
}
```

At the end of the entry point, `definePlugin` preserves manifest order and the project declaration while binding components to the two views. Both use `useData` to cancel requests on unmount. The file service checks permissions and applies filters. On denial, stop without displaying source content or retrying through direct disk access.

## Edit and save

Edit the source below the preview. Add a line containing `Compass` to `Pack.xxx`, check the preview and click **Save · Pack.xxx**. Open `Trip.xxx`, change the `title` in `index.json` and edit `body.txt`. Save just the body, check that the title on disk is unchanged, then save the index. Close and reopen both resources to verify all three changes.

Each file has its own draft, last read text and revision. The two saves in a directory are independent. A conflict on the second file leaves the first save in place. The preview reflects the drafts. Invalid input disables saving across the view until corrected. Input locks briefly during a save. Read-only files and files without a revision cannot be saved.

In `Editor.commit`, `row.save(row.text, row.base.revision)` submits the draft with its matching revision. A single file uses `studio.api('save', { path: item.path, text, revision, returnRead: true })`. A project child uses `files.save(name, text, revision)`. On success, update the baseline and input with the returned revision and `result.text ?? row.text` to preserve any filtering by the file service.

## Reproduce and resolve a version conflict

1. Add a line containing `Boots` to the list in Studio. Leave it unsaved. In another editor, append a new line containing `Hat` to the same `Pack.xxx` on disk and save.
2. Click Save in Studio. The file service rejects the stale write. The example reads the file again through the service and shows the current file below the draft if its revision changed. Check that the draft still contains `Boots` and the disk still contains `Hat`.
3. Compare both versions and manually add `Hat` to the draft. Click **Use this revision and keep draft**. This only updates the local baseline. It does not merge or write anything. Check that both items are present and save again. A further external change triggers another conflict.
4. Repeat with `Trip.xxx/body.txt`. Try two different valid titles for `index.json` as well. Resolve each affected file separately.

If the read fails or the revision is unchanged, the editor reports a failed save and keeps the draft and original revision. Check permissions and paths first. Never retry without a revision. Drafts live only in the current view, so resolve changes before closing.


## Verify and adapt

- **Test failures**. In another terminal in the same lab directory, run the commands below. Both new resources should show “Cannot read or parse” and their name. Add the missing list item or file, then close and reopen the tab. The example does not subscribe to changes.

```sh
printf 'Title only\n' > Bad.xxx
mkdir Missing.xxx
cp Trip.xxx/index.json Missing.xxx/
```

- **Check matching**. If you see plain text or a folder, check the query results and launch directory, then review Settings → General → Type mappings. With the plugin disabled, the folder remains browsable where access allows.
- **Use your own suffix**. For files alone keep the first contribution and `PackingList`. For directories keep the last two and `Trip`. Update the entry bindings, all remaining `extensions` and sample names, then redeploy. See also the revision-aware editor (`studio extension skill studio/development.md`).
