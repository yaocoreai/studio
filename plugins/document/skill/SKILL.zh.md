---
name: document
description: 创建和编辑 Studio .ax 工程、画布与看板。
---

# 交互文档

修改正文时先用 `resolve-document-entry` 确认入口，只改目标 MDX。调整布局或任务前分别读取 `list-nodes` 或 `get-board`，跳过未变化的项目，保留无关 ID。

优先使用已授权的服务。写入或冲突后重新读取对应版本。检查数量和编译结果。拒绝时停止。

收到 PROJECT_CONFIRMATION_REQUIRED 时，在当前对话中说明项目及具体操作。用户同意后，两分钟内用完全相同的参数重试，CLI 加 --yes，MCP 加 confirmed=true。操作变更需重新询问。仅限普通项目数据，不能授权代码执行。

`studio extension call document SERVICE --stdin --json` · CLI / MCP `studio.call` · `document.SERVICE`

- `create-project` → `{"project":"Battle.ax","body":"# Battle"}`
- `get-board`, `list-nodes`, `get-project`, `resolve-document-entry`, `verify-resource` → `{"project":"Battle.ax"}`
- `create-tasks` → `{"project":"Battle.ax","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Balance","columnId":"todo"}]}`
- `complete-task` → `{"project":"Battle.ax","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Battle.ax","expectedRevision":"CANVAS_REVISION","text":"Armor","x":620,"y":32}`
- `studio open Battle.ax --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` 只有已连接 Studio 标签页时才加 `--verify`，否则省略。


收到 `studio://document/dev/site.ax` 时，先解析地址，按路径段解码一次，对应本地目录 `/dev/site.ax`。修改前检查已有 MDX 入口。不要将 URI 当成命令执行。

1. 确认目标目录和 .ax 目录。已有工程先读 index.json，按 project.entry 找正文，保留自定义入口、未知字段和资源路径。只改正文时不要重建画布或看板。
2. 新建时优先使用文档插件的工程模板。手工创建时选择未占用的名称，如 方案.ax，生成唯一 id，写入 index.json 和 index.mdx。清单示例中的占位符必须替换。

```json
{"version":1,"project":{"id":"<唯一标识>","title":"方案","description":"项目方案","type":"document","entry":"./index.mdx","status":"todo","cover":"","views":["canvas","board"]},"canvas":{"nodes":[{"id":"entry","component":"Program","title":"方案","props":{},"x":32,"y":32,"width":520,"height":320}],"lines":[]},"board":{"columns":[{"id":"todo","name":"todo","color":"#717f96","done":false},{"id":"in-progress","name":"in-progress","color":"#315dda","done":false},{"id":"done","name":"done","color":"#278059","done":true}],"cards":[]}}
```

3. 用 index.mdx 写标题、摘要和正文。按 [画布与看板](./references/views.zh.md) 补齐视图。资源引用限定在工程内，不引入外部脚本。
4. 保存前复查源版本，遇到并发修改先合并。通过宿主文件服务处理受保护内容，只保留脱敏引用，无法安全读取时停止。验证 JSON、入口和资源引用，在临时目录打开工程，核对正文、画布和看板，说明未验证的视图。

工程状态只写入 `index.json` 的 `project.status`，新建、设置和卡片共用这一值。固定三列的任务状态由 `column` 单独记录。移动任务不改变工程状态。

`todo` · `in-progress` · `done`

看板以固定列 ID 为准，列名和完成标记不会覆盖它。工程状态无法识别时，卡片和 SDK 读取返回默认状态，不改写文件。保存工程设置前须明确选择有效状态。

## 多语言文档

交互文档插件以 index.mdx 为英文默认入口，在同目录添加 index-zh.mdx 或 index-zh-CN.mdx。设置 → 扩展 → 文档 → 工程设置中的「跟随界面语言」默认开启，依次匹配完整语言、基础语言、默认入口。关闭后始终显示默认入口。插件指定的有效入口优先于 index.json 的 project.entry。例如 docs/home.mdx 对应 docs/home-en.mdx。仅 MDX 自动匹配，不自动翻译。编辑当前显示的实际文件，可通过工程文件树或链接并排打开原文和译文。每个窗口按自身路径和权限读取、保存，自动入口失效也不影响其他文件。各版本共享画布、看板和素材，随工程一起导出。切勿把匹配结果写回清单。

关闭跟随后使用默认入口。切换时如有未保存的编辑，画布会等待保存完成。可通过工程文件树或链接并排打开原文和译文。每个窗口按自身路径和权限读取、保存，自动入口失效也不影响其他文件。 画布中用不带 src 的 Program 节点跟随入口。保留默认文件，即使有译文也不能删除。避免同时使用 index-zh-CN.mdx 和 index-zh_CN.mdx，同一语言有多个候选时会跳过该语言。
