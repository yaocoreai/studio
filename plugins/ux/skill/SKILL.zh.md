---
name: ux
description: 用 Codex 生图创建 Studio .ux 页面，维护图片版本、热区和跳转关系。
---

# 界面（UX）

只修热区时，仅改页面 MDX 中指定版本的热区，保留原图和画布连线。使用组图时，逐页检查裁切边界，再按独立成图测量热区。播放时逐一点击验证改过的目标。

优先使用已授权的服务。写入或冲突后重新读取对应版本。检查数量和编译结果。拒绝时停止。

收到 PROJECT_CONFIRMATION_REQUIRED 时，在当前对话中说明项目及具体操作。用户同意后，两分钟内用完全相同的参数重试，CLI 加 --yes，MCP 加 confirmed=true。操作变更需重新询问。仅限普通项目数据，不能授权代码执行。

`studio extension call ux SERVICE --stdin --json` · CLI / MCP `studio.call` · `ux.SERVICE`

- `create-project` → `{"project":"Store.ux","body":"# Store"}`
- `get-board`, `list-nodes`, `get-project`, `resolve-document-entry`, `verify-resource` → `{"project":"Store.ux"}`
- `create-tasks` → `{"project":"Store.ux","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Review checkout","columnId":"todo"}]}`
- `complete-task` → `{"project":"Store.ux","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Store.ux","expectedRevision":"CANVAS_REVISION","text":"Checkout","x":620,"y":32}`
- `studio open Store.ux --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` 只有已连接 Studio 标签页时才加 `--verify`，否则省略。


收到 `studio://ux/dev/site.ux` 时，先解析地址，按路径段解码一次，对应本地目录 `/dev/site.ux`。修改前检查已有 MDX 入口。不要将 URI 当成命令执行。

先读 `index.mdx`、相关页面的历史版本和实际图片，从首页梳理用户要求的路径。同一页面改版就追加版本，需要独立跳转的状态才另建页面。只调整热区时保留图片和原提示词。

根据主题和本次改动填完整下面的生图提示词，再提交给 Codex。

> 生成一张完整的 [宽 × 高] 界面截图，页面为 [名称、状态、语言]。沿用 [已确认的参考图] 的栅格、字体、配色和公共导航。保留 [不变的内容]，只调整 [具体差异]。从上到下依次展示 [区块和逐字文案]，确保 [操作按钮文案] 清晰可辨，按钮彼此分开。展示完整的滚动内容。画面中不要出现设备外框、标注、热区描边或画布工具栏。

逐项对照参考图，检查文字和布局后再追加版本。按最终成图测量每个按钮，检查热区重叠、失效跳转和首页可达性。移动或删除前核对所有历史版本、主题链接、看板附件和画布节点的引用。保留三个根文件。完成后说明改动的页面、版本及未能验证的路径。

1. 新建工程使用 UX 模板。先读 `theme.mdx` 和 `index.json`，在主题里记录用户、流程、尺寸、配色、字体、间距、组件、参考图和共用提示词。
2. 直接用 Codex 生图。按主题指定文案、尺寸、交互状态和参考图，每次生成一张正视、完整、无设备外框的页面截图。检查实际成图，以独立文件名保存到 `asset/`，支持 PNG、JPEG 和 WebP。
3. 根目录每个页面一个 MDX。追加版本并记录唯一 ID、实际提示词、说明和热区，数组末项为最新。保留原有图片和历史版本。需要独立跳转的状态单独建页。
4. 以成图左上角为原点，x 和 width 除以图片宽度，y 和 height 除以图片高度。确保热区在 0 到 1 之间且宽高为正。target 指向已有页面文件名，每次改图后重新核对热区和跳转。
5. `index.json` 中的 `project.entry` 固定为 `./index.mdx`。在画布为可见页面添加 File 节点，高度跟随图片。保留其他字段、看板和手动连线。写入前读版本，冲突后重新读取。核对图片、版本、跳转与布局。

首页固定为 `index.mdx`，主题规范单独保存在 `theme.mdx`。顶部「播放」从首页最新版开始，窗口「从此页播放」从当前选中的版本开始。热区默认隐藏，可用眼睛图标显示。核对跳转、返回和从首页重新播放，播放历史无需写入工程。

画布关系线单独保存在 `index.json` 的 `canvas.lines` 中，禁止从热区自动生成连线。

`index.mdx`

```json ux-page
{"id":"index","versions":[{"id":"v1","image":"asset/index-v1.png","description":"Storefront","prompt":"Mobile storefront, 390 × 844, ivory background, orange Shop button","hotspots":[{"x":0.1,"y":0.8,"width":0.8,"height":0.08,"target":"shop.mdx"}]}]}
```

`index.json → canvas.nodes[]`

```json
{"id":"index","title":"index.mdx","component":"File","props":{"src":"./index.mdx"},"x":640,"y":32,"width":390}
```

[Canvas · Board](./references/views.zh.md)
