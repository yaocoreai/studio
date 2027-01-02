# 自定义文件与目录格式开发

用同一个 .xxx 后缀学习文件和目录的解析、编辑、保存与版本冲突处理。下方包含完整示例。已有项目请按需复用代码，保留原有清单与数据。

桌面完整版内置 Node.js、React、React DOM、TypeScript、esbuild 和 SDK 类型声明，无需检查系统 Node.js。npm 版按需安装开发工具。用 `studio extension toolchain --dry-run --json` 检查状态。若为 `missing`，在可信目录运行一次 `studio extension toolchain`，从配置的 npm 源下载指定版本到用户共享缓存，不修改项目。已有项目优先使用本地依赖，额外的库请在项目内安装。

使用 npm 版时，在启动 Studio 前运行 `node --version` 和 `npm --version`。按需独立版在准备缺失的工具前执行这两项检查。如果检测不到任一命令，或 Node.js 低于 24，建议从 [Node.js 官网](https://nodejs.org/) 安装带 npm 的 Node.js 24 或更高版本。重新打开终端并再次检查，仍找不到命令时请检查 PATH。

在 macOS 或 Linux 终端创建临时练习目录。先审核源码，再构建。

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

仅在创建成功并进入新 lab 目录后继续。后续命令均在此目录执行。

```sh
studio extension build ./format-reader
studio extension deploy ./format-reader --local --dry-run
```

计划中应有 `read`、`write` 权限和 `read`、`save` 服务。已部署旧版的用户也要重新审核新增的写权限并部署。确认源码和依赖可信后执行部署，按本机提示完成授权。始终从含有项目清单的 `lab` 目录启动，Studio 从其中的 `studio.plugins` 找到插件源码。

```sh
studio extension deploy ./format-reader --local --yes
studio extension resolve Pack.xxx --json
studio extension resolve Trip.xxx --json
studio . --open
```

两次查询的 `id` 都应为 `format-reader`，目录还应返回 `projectType` 为 `format-reader:trip`。在资源管理器中分别打开这两个资源，按下面两节核对结果。

## 文件解析器

查看清单的第一项贡献。文件只需要一个 `resource.views`，其中 `dir` 为 `false`。

```json
{"slot":"resource.views","id":"packing-list","title":"Packing list","render":true,"match":{"dir":false,"extensions":[".xxx"]}}
```

用 UTF-8 保存清单。第一行是标题，之后每个非空行是一件装备，至少要有一件。

```text
Day hike
Water
Map
```

在入口中找到 `PackingList`。它用 `studio.api('read', { path: item.path }, signal)` 读取完整文本，拒绝预览片段，再调用下列函数。打开文件后应看到标题 **Day hike** 和两个列表项 **Water**、**Map**。

```ts
function parseList(text: string) {
  const [title, ...lines] = text.split(/\r?\n/).map((line) => line.trim());
  const entries = lines.filter(Boolean);
  if (!title || !entries.length) throw Error("Invalid list");
  return { title, entries };
}
```

要改成自己的行格式，先改 `parseList` 的分行和校验规则，再让组件渲染它返回的字段。条目作为文本显示，不执行文件里的 HTML。

## 目录解析器

目录使用两项贡献。`project.types` 把目录识别为工程，`resource.views` 指定打开时的视图。两者都匹配目录。示例只打开已有工程，因此无需 `project.templates`。

```json
[
  {"slot":"project.types","id":"trip","match":{"dir":true,"extensions":[".xxx"]}},
  {"slot":"resource.views","id":"trip","title":"Trip","render":true,"match":{"dir":true,"extensions":[".xxx"]}}
]
```

索引保存标题，内容为 `{"title":"Ridge trail"}`。正文是纯文本。打开目录后应看到标题 **Ridge trail** 和正文 **Meet at the north gate.**，正文保留换行。

`Trip` 通过 `projectFiles(studio, item.path)` 以当前目录为根，依次调用 `files.read('index.json', signal)` 和 `files.read('body.txt', signal)`。文件名固定，不接受索引提供的任意路径。两个读取都成功后才解析。

```ts
function parseTrip(index: string, body: string) {
  const title = JSON.parse(index.replace(/^\uFEFF/, ""))?.title;
  if (typeof title !== "string" || !title.trim() || !body.trim())
    throw Error("Invalid trip");
  return { title: title.trim(), body };
}
```

入口末尾的 `definePlugin` 按清单顺序保留工程声明，并为两个视图绑定组件。两者都用 `useData` 在卸载时取消请求。文件服务仍会检查权限并执行过滤。读取被拒绝时停止，不回显原文或改用磁盘读取。

## 编辑和保存

在预览下方编辑源文本。试着给 `Pack.xxx` 增加一行 `Compass`，检查预览，再点“保存 · Pack.xxx”。打开 `Trip.xxx`，修改 `index.json` 的 `title` 和 `body.txt` 的正文。先只保存正文，检查磁盘上的标题没有变化，再保存索引。关闭并重新打开，核对三处改动。

每个文件有自己的草稿、上次读取的文本和版本号。目录的两次保存相互独立，第一份保存成功后，即使第二份冲突也不会回滚。预览显示当前草稿。格式无效时整个视图暂停保存，修正后恢复。保存期间暂时锁定输入。只读文件或缺少版本号的文件不能保存。

在 `Editor.commit` 中，`row.save(row.text, row.base.revision)` 把草稿和对应版本一起提交。普通文件调用 `studio.api('save', { path: item.path, text, revision, returnRead: true })`，目录子文件调用 `files.save(name, text, revision)`。成功后用返回的版本号和 `result.text ?? row.text` 更新基准和输入框，保留文件服务过滤后的结果。

## 复现并处理版本冲突

1. 在 Studio 中给清单增加一行 `Boots`，暂不保存。用另一个编辑器在磁盘上的同一份 `Pack.xxx` 末尾另起一行添加 `Hat` 并保存。
2. 回到 Studio 点保存。旧版本写入被拒绝。示例通过文件服务重新读取，若版本已变化，会在草稿下方展示当前文件。检查草稿仍含 `Boots`，磁盘仍含 `Hat`。
3. 对照两份内容，手动把 `Hat` 合入草稿。点“以此版本为基准，保留草稿”。这一步只更新本地基准，不合并也不写入。确认两项都在后再点保存。若期间文件再次变化，会再次提示冲突。
4. 在 `Trip.xxx/body.txt` 上重复操作。也可用两个不同的有效标题测试 `index.json`。每次只处理发生冲突的文件。

如果重新读取失败或版本未变，界面提示保存失败，保留当前草稿和原版本。先检查权限和路径。不要去掉版本参数重试。草稿只保存在当前视图内，关闭前请先处理。


## 验证与改造

- **测试错误处理**。在另一个终端进入同一个练习目录，执行以下命令。打开两个新资源都应显示“无法读取或解析”和资源名。补齐清单条目或缺失文件后关闭标签再打开。示例没有订阅文件变化。

```sh
printf 'Title only\n' > Bad.xxx
mkdir Missing.xxx
cp Trip.xxx/index.json Missing.xxx/
```

- **检查匹配**。若显示普通文本或文件夹，先核对上面的查询结果和启动目录，再检查“设置 → 通用 → 文件类型映射”中的偏好。停用插件后，在权限允许的情况下仍可浏览目录。
- **换成自己的后缀**。只做文件时保留第一项贡献和 `PackingList`，只做目录时保留后两项和 `Trip`。同步修改入口绑定、所有保留的 `extensions` 和样例名称，重新部署。另见带版本检查的编辑器 (`studio extension skill studio/development.md`)。
