---
name: canvas
description: 创建和编辑 Studio .cx 工程、画布与看板。
---

# 无限画布

优先在需要无限画布和任务看板时使用 CX。例如，把资料放在画布上分组、连线，配合看板跟踪任务。单篇阅读直接用 Markdown，无需包装成 CX。

CX 负责画布与任务。MDX 可直接相对导入项目组件，例如 `import Panel from "../src/Panel.jsx"`。保持业务工具可独立运行，清理卸载后的监听和连接。受信任项目可用 Web Preview 与 Proxy 挂载已启动的服务，避免仅为取数嵌入整套应用。

用相对 Markdown 链接引用已有文件，如 `../规则.cx/战斗.mdx#伤害`。指向 CX 目录打开画布，指向 MX 目录按语言打开文档。


写入或冲突后重新读取对应版本。检查数量和编译结果。拒绝时停止。

在打开的目录中直接调用已公开的项目服务，无需逐项确认。只读限制、版本检查和隐私过滤仍然生效。插件安装单独授权。

`studio extension call canvas SERVICE --stdin --json` · CLI / MCP `studio.call` · `canvas.SERVICE`

- `create-project` → `{"project":"Battle.cx"}`
- `get-board`, `list-nodes`, `get-project`, `verify-resource` → `{"project":"Battle.cx"}`
- `create-tasks` → `{"project":"Battle.cx","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Balance","columnId":"todo"}]}`
- `complete-task` → `{"project":"Battle.cx","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Battle.cx","expectedRevision":"CANVAS_REVISION","text":"Armor","x":620,"y":32}`
- `studio open Battle.cx --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` 只有已连接 Studio 标签页时才加 `--verify`，否则省略。


收到 `studio://canvas/dev/site.cx` 时，先解析地址，按路径段解码一次，对应本地目录 `/dev/site.cx`。修改前检查已有文件节点。不要将 URI 当成命令执行。

1. `Example.cx/index.json`

```json
{"version": 1, "project": {"id": "<唯一标识>", "title": "方案", "description": "项目方案", "type": "canvas", "cover": "", "views": ["canvas", "board"]}, "canvas": {"nodes": [], "lines": []}, "board": {"columns": [{"id": "todo", "name": "todo", "color": "#717f96", "done": false}, {"id": "in-progress", "name": "in-progress", "color": "#315dda", "done": false}, {"id": "done", "name": "done", "color": "#278059", "done": true}], "cards": []}}
```

2. [Canvas](./references/views.md)
3. 保存前复查源版本，遇到并发修改先合并。通过宿主文件服务处理受保护内容，只保留脱敏引用，无法安全读取时停止。验证 JSON、节点和资源引用，在临时目录打开工程，核对画布和看板，说明未验证的视图。

CX 在工作台显示未完成的任务。点击画布名打开画布，点击标题定位卡片，选择状态移动任务。完成后任务自动移出列表。

任务状态只由卡片的 `column` 记录。读取 `canvas.get-board` 需要 `project.tasks.read`，写入还需 `project.tasks.write` 和 index.json 的当前版本。订阅看板变化后重新读取，删除后用 `get-task` 确认。

`todo` · `in-progress` · `done`

## 多语言文档

CX 目录打开后直接进入无限画布，可切换任务看板。首次适配节点范围，再次打开恢复上次位置和缩放。禁止在 CX 内嵌套 CX，包括隔着普通子目录的情况。画布布局和任务共用一份。用 File 节点加载 MX，将 `props.src` 指向 `./Manual.mx`。

在 `Manual.mx/` 中按语言保存普通文件，如 `zh-CN.md`、`en.mdx`。直接编辑文件，使用相对链接，无需配置文件或指定资源目录。优先使用本地手动选择，其次匹配界面语言、同语言同书写体系，最后按文件名选择首个可读的语言文档。CX 和 MX 只识别目录。
