---
name: studio-development
description: 开发、调试和打包 Studio 插件，注册插槽贡献并验证权限。
---

# 插件开发

项目插件通过试运行审查后，执行 `studio extension deploy ID --yes --json`。仅预览用 `studio extension dev ID --yes --json`。按插件 ID 操作，使用与已打开可写目录相同的 Studio 安装。已信任的普通本地构建会自动完成，仅在工作台要求时请用户审核。等待命令返回，不在聊天中索取密码或验证码。Mac App 无需终端。工作台托管一个预览，替换预览、部署同一插件或关闭服务时结束。打开预览地址，用 `-p PORT` 选择端口。逐个执行 `studio open PATH --verify --json`，将 verification.viewer 与 `studio extension resolve PATH --json` 对照，交互需另行验证。

先用 `studio extension list --sources --json` 查找已有项目插件。`studio extension create inspector`、`studio extension dev inspector` 和 `studio extension deploy inspector` 默认指向当前项目。个人插件加 `--global`，独立包的 create 和 dev 加 `--standalone`。修改生成的 skill/SKILL.md，在返回的源码目录内审核并安装依赖。团队共享源码和依赖锁文件，审查后用 `npm ci` 安装。预览和部署可先用 `--dry-run` 查看计划，再交互确认。自动化需审核后显式使用 `--yes`。部署后已打开的目录会加载更新。用 `studio extension info inspector --local --json` 和 `studio extension skill inspector` 验证。

构建和开发日志默认使用英文。运行 `npm run dev` 或 `studio .`，在资源管理器中打开 `.git`。在可写文件夹中，内置「版本」插件直接可用。可在「设置 → 版本」中撤销或恢复原生执行权限。

文件夹窗口会自动识别本地插件的安装、更新和卸载，包括首次创建或移除 `.studio/extensions.lock.json`，无需重启。窗口设置和存储位置保持不变。正式 App 只加载已安装的插件包。运行 `npm run dev` 时，在 `.studio/plugins/` 新增源码会提示确认信任，删除源码目录会结束预览。若有未保存的编辑，请先保存以便刷新视图。

`npm run dev` 在终端输出本地地址，默认不打开浏览器。按 Ctrl+C 停止服务。关闭浏览器标签页会保留终端开发服务。npm 意外退出时，启动器会停止本次构建和服务子进程。源码变更通过文件系统通知检测，每 30 秒补查一次。通知不可用时回退到轮询。

`@studio/sdk` · `@studio/sdk/server` · `parseResourceRange(uri)` · `formatResourceRange(uri, range)` · `readTextRange(text, range)` · `replaceTextRange(text, range, replacement)`

将每棵树独立的 `useTreeSelection(scope, drop)` 传给 `FileTree.selection`。`dragFiles` 和 `droppedFiles` 只传递路径及来源范围，接收方必须重新校验。`explorer.request-file-operation` 接收 paths、operation（copy、move、delete）和可选 target，需要 explorer.dialogs.run、read 和 write。仅用户确认且全部完成时成功。`explorer.add-favorites` 需要 explorer.favorites.write 和 read。两者均要求声明 consumes，限 1–32 项。

`@studio/sdk` → `resourceAddress`, `fileSelection`, `aiInstructions`. `@studio/ui` → `ResourceStatus`, `ResourceProperties`, `resourceCopyActions`, `menuGroups`. Explorer → `file.menu`, `folder.menu`, `project.menu`, `resource.menu`, `resource.properties`. Files → `file.status`.

通过 `@studio/ui` 使用 Button、IconButton 和 Input。右键菜单用 `MoreMenu` 的 context 模式，悬停提示用 `ActionTooltip`，行内提示用 `InlineMessage` 的 alert 或 status 类型，折叠区用 `Disclosure`。菜单中的 `pickFiles` 只返回用户选择的文件。`downloadFile` 仅接收已准备好的 Blob 或数据地址，扩展负责权限与导出检查。

弹出层统一使用 `@studio/ui`。对话框使用 `Modal`、`DialogForm` 或 `ConfirmDialog`。侧栏使用 `Sheet`，传入 title、open、onOpenChange，可用 side 选择 left 或 right。抽屉使用 `Shadcn.Drawer`。锚定面板使用 `PopoverPanel`，非交互提示使用 `StatusOverlay`。短消息通过 `useStudio().notice` 由布局的 `NoticeHost` 展示。

通过 `settings.content` 提供设置页时，用 `@studio/ui` 的 `PreferenceGroup` 分组，`PreferenceRow` 排列标签、说明与控件，布尔选项使用 `PreferenceSwitch`。可选的 `description` 随标签显示。为输入框指定与 `htmlFor` 对应的 ID。

扩展在 SKILL.md 的 YAML 文件头用单行 description 描述用途，最多 200 个字符，勿含控制字符、反引号或尖括号。无有效摘要仍可浏览。布局通过 manage 授权的 `connectDiscovery` 调用 inspect 查看目录和托管区，dismiss 记住拒绝，preview 提交 id 和 enabled，apply 再提交相同参数、token 和 confirmed 为 true。服务端重新检查文件版本与待写内容。正文通过 `skillText` 按需读取。扩展指南跟随扩展启停。编写指南时运行 `studio extension skill studio/skill.md`。

请把个人指引保留在标记外。安装、升级或切换扩展不会增加指引长度。


explorer.canvas 和 explorer.difference 均为标签栏下的单视图插槽，不提供文件内容。替代视图按自身权限查询标签和文件。

用 `item.fragment` 定位标题，用 `item.navigationId` 区分重复跳转。两者都不持久化。内置链接转发需要 resource.links。

## 高级组件

在组件中心点击卡片标题进入 MDX 详情页。高级组件分组展示 `@studio/ui` 的 `AppTable`（别名 `DataTable`）、`AppForm`（`Form`）和 `AppDataView`（`DataView`）。示例使用本地数据，扩展负责权限检查、请求、持久化和校验。 使用稳定的 getRowId。通过 filterForm.query 管理筛选，或提供 navigation.search 和 navigation.replace 同步查询字符串。仅在受信任的注册式扩展构建时编译导入的 MDX，扩展需声明 @mdx-js/mdx。请勿将用户文档作为组件代码导入。

AppForm 按表单自身宽度排版，默认在 40rem 以下显示一列，达到 40rem 后显示两列。layout.columns 和 columnSpan 的 sm 至 2xl 断点依次为 40、48、64、80、96rem。显式指定数字时列数固定。标准控件默认高 32px、字号 14px，紧凑模式下高 28px、字号 13px。

## 选择开发和交付方式

- 个人使用选 `--global`，源码在 `~/.studio/plugins/<id>/`。当前项目使用选 `--local`，源码在启动目录的 `./.studio/plugins/<id>/`。按用户指定的范围执行，不能因为项目内已有同名插件而自行切换环境。
- 本地插件从启动目录执行下列示例。个人插件把所有 `--local` 换成 `--global`，并把 npm 的目录改成 `~/.studio/plugins/outline`。已有源码时跳过创建，dev 和 deploy 可直接指定 `./目录`。
- 先核对源码、依赖、权限、服务和目标目录。预演校验清单、必需插件和入口路径，不运行构建。不要把安装目录当作源码。确认信任后才能用 `--yes` 运行构建。预览有实际目录权限，用虚构文件测试。用户只要求开发或预览时，不执行部署。

用 `studio extension store list` 查看各产物的字节数、安装引用、回滚引用和可释放空间。用 `studio extension store prune --dry-run` 预览后，再用 `studio extension store prune` 手动清理无引用产物。三个命令都支持 `--json`。没有自动清理。停用的插件和可回滚快照都会保留产物，卸载后也可能有快照引用。

```sh
studio extension create outline --local
npm --prefix ./.studio/plugins/outline install
studio extension dev outline --local --dry-run
studio extension dev outline --local --yes
# Ctrl+C
npm --prefix ./.studio/plugins/outline run typecheck
studio extension deploy outline --local --dry-run
studio extension deploy outline --local --yes
studio extension info outline --local
```

检查保存、冲突、构建失败后恢复、草稿保护及窄屏显示。权限或服务变更后重新预演并授权。正式更新用 deploy，回退先运行 `studio extension rollback outline --local --dry-run`。本地交付无需发布。只有用户需要分发时才走下方打包安装流程。

## 实现与分发

1. 写出调用链。确认插槽提供方、贡献 ID、输入上下文、权限执行方、缺失依赖时的行为。先查当前版本 docs/runtime.ax/index-zh.mdx、公开 SDK 和提供方清单。使用独立插件 ID，避免改动官方预设。
2. 从 [命令插件模板](templates/command/plugin.json) 所在目录复制到新目录，替换包名、ID、标题和命令。模板只在用户执行命令时回应。package.json 的 studio.manifest 指向 plugin.json，两处版本一致。按需添加 permissions 和 services。
3. 增加视图时声明 contributes.slots。欢迎卡片使用 dashboard.widgets，设置详情使用 settings.content。替换公开视图时沿用目标 slot 和贡献 id，声明 render 为 true，独立申请权限。React 视图使用 @studio/ui 与 @studio/sdk，声明 entry 和 viewBundle，入口贡献顺序与清单一致。工程插件用 `studio extension create <id>` 创建，安装开发依赖后用 `studio extension build <目录>` 构建。通过 project.types、project.templates、resource.views 声明工程，使用 projectFiles 读写与交换。
4. 文件操作走宿主文件服务和过滤器，验证失败即拒绝。不可读取其他插件 DOM、导入内部源码或自行访问磁盘。停用时释放订阅、视图、定时器和任务。
5. 在包目录执行 npm pack --dry-run 核对入口，再执行 npm pack。在临时 HOME 和虚构目录运行 studio extension install ./包名.tgz --local 和 studio doctor。检查授权前后、可选依赖缺失、重复启停、卸载恢复和窄屏滚动。发布前检查版本、包内容和权限变化，仅在用户明确要求时发布。


调用 `projectFiles(studio, item.path).list('', signal, { metadata: true })` 可在一次列表请求中获取普通文件的可选字段 `size`（字节）、`modified` 和 `created`（Unix 毫秒）。需要 `read` 权限和 `list` 服务，无需工作台根路径。默认省略这些字段。目录、受保护条目和链接不返回这些信息，文件系统不提供创建时间时省略该字段。时间戳不能代替写入版本。

## 按需查询公开契约

先用 `studio docs interfaces <id> --json` 确认插件状态、提供的插槽和贡献。仅查询所需条目，例如 `studio docs sdk projectFiles --json` 或 `studio docs ui Button --json`。在设置的「通用 → 帮助文档」查看示例。

提供方在 exposes.slots 声明上下文并实际渲染 Slot。services 申请宿主能力，provides 声明 host 命令与 input/output，调用方声明 consumes 后用 useExtensionServices().call。公开参数限非敏感标量，通过 exposes.settings 定义，跨插件在 consumesSettings 按 owner.key:read 或 :write 分别申请。用 usePluginSettings 读后写，清理订阅，验证停用、未授权、冲突和只读。对照设置页底部开发者接口与实际调用。

编译视图通过 `pluginStorage(useStudio(), area)` 使用插件独享的配置、缓存和持久数据。位置及身份由宿主决定，不存凭据或已还原的内容。

`config | cache | data` · `services: ["pluginStorage"]` · `permissions: ["plugin.storage.read", "plugin.storage.write"]` · `studio docs sdk pluginStorage --json`

## 独占插槽与查看器

独立工程由 `project.types` 识别，`presentation` 默认是 `package`。资源管理器将它显示为一个资源，快速打开可选中工程，普通搜索不进入内部。需要显示子项的工程声明 `folder`。两者都保留 `dir: true`。右键「以文件夹方式打开」只改变当前标签页。未识别的目录仍可浏览，受保护资源仍受文件服务限制。

资源管理器通过 `resource.views` 提供基础文本编辑器和目录浏览器。用 `condition` 仅限定 `item.dir` 来注册通用视图。用 `match.dir` 和 `match.extensions` 注册指定后缀。临时选择、后缀默认项、匹配后缀的自动视图、通用默认项、通用自动视图依次生效。同一范围内按角色和顺序选择，空间使用 `fallback`。设置 → 通用 → 文件类型映射中的「所有文件」「所有目录」分别保留通用默认项。

先查下方契约。提供方在 `exposes.slots` 声明 `mode: "single"`、`selectable: true` 和 `mapping.keys`（资源用 `["item.dir", "item.ext"]`）。用 `Slot` 挂载，`registry.get` 枚举，`registry.resolve` 解析。多个工具可共存，文件过滤器仍依序执行。

把下面一项加入 `contributes.slots`，入口按相同顺序提供视图。用独立 ID 避免替换官方视图。权限和条件匹配后，临时选择优先于用户默认值，再选官方 primary、扩展 primary、editor、fallback。同级按 order 排序。alternative 只供显式选择或用户设为默认。openWith 可限制菜单候选。

用 `ResourceView` 挂载文件，`resolveViewer` 查询候选。官方文件页只切换预览和编辑，自定义插件可选用 `ViewerSwitcher`。自定义操作仅在用户点击时调用 `requestViewer(owner, id)`。`useSlotMappings` 可查询映射，第三方不能写入默认值。引导用户到「设置 → 通用 → 文件类型映射」。用虚构文件验证未保存时拒绝切换、受保护数据隔离、插件停用回退、恢复关联与重置。

官方文件树和内容导航栏不提供查看器菜单。用一个按钮在预览和编辑之间切换，预览时禁止修改和写入。切换模式不改变类型映射。默认映射更新时，未指定查看器的已打开资源会跟随更新。草稿保存前保留当前视图。用虚构文件验证保存后切换、刷新后保留和重置默认值。

同后缀的文件和目录分别保存默认查看器。资源类别与映射状态可组合筛选。右键工程选择「以文件夹方式打开」，仅浏览内部文件。在新建文件中选择工程类型即可初始化模板。

`resourceKind(useStudio(), item)` · `match.dir = false` (单个文件) · `match.dir = true` + `project.types` (工程文件夹)

```json
{
  "slot": "resource.views",
  "id": "outline.markdown",
  "title": "Outline",
  "role": "alternative",
  "render": true,
  "match": {
    "dir": false,
    "extensions": [
      ".md",
      ".markdown"
    ]
  }
}
```

```sh
studio docs slots explorer --json
studio docs interfaces files --json
studio docs sdk resolveViewer --json
studio docs sdk useSlotMappings --json
studio docs ui ViewerSwitcher --json
```

## 工程识别与查看器能力

在 `project.types` 声明目录后缀和 `identify`。`allFiles`、`anyFiles`、`allDirectories` 分别要求全部文件、任一文件和全部目录，只检查直接子项。使用 `list` 返回的 `item.projectState` 和 `item.projectType`，不要按后缀推断工程。`resource.views` 用 `projectType` 限定工程，并声明 `viewerCapabilities`。`resolveViewer` 返回 `reason` 和 `diagnostics`。使用 `ViewerSwitcher` 的插件在 `consumes` 声明 `layout.open-settings`。能力不授予权限。

```json
[
  {"slot":"project.types","id":"book","match":{"dir":true,"extensions":[".book"]},"identify":{"allFiles":["index.json"]}},
  {"slot":"resource.views","id":"book","match":{"dir":true,"extensions":[".book"]},"projectType":"demo:book","viewerCapabilities":{"preview":true,"edit":false,"convert":true,"export":true},"render":true}
]
```

### .ax 工程与任务状态

工程状态只写入 `index.json` 的 `project.status`，新建、设置和卡片共用这一值。固定三列的任务状态由 `column` 单独记录。移动任务不改变工程状态。

`todo` · `in-progress` · `done`

看板以固定列 ID 为准，列名和完成标记不会覆盖它。工程状态无法识别时，卡片和 SDK 读取返回默认状态，不改写文件。保存工程设置前须明确选择有效状态。

读取 `document.get-board` 需要同时声明 `project.tasks.read` 和 `project.info.read`。返回的 status 是工程状态，revision 只用于看板写入。修改工程状态应使用 get-project-status 返回的版本。

只查任务时用 `list-tasks` 或 `get-board-summary`，仅需 `project.tasks.read`。写任务另需 `project.tasks.write`，改工程状态需要 `project.info.read` 和 `project.info.write`。先读初值，再分别订阅工程和看板变化，收到通知后重读。删除时在当前看板请求确认，返回 true 只表示已受理。取消不会删除，确认后用 `get-task` 核对。

```tsx
useExtensionEvent('document.status-changed', refreshStatus, onError, { project })
useExtensionEvent('document.board-changed', refreshTasks, onError, { project })
const actions = useExtensionActions()
const requestDelete = () => actions.run('document.delete-task', {
  path: project, id, expectedRevision: board.revision,
})
```

## 按需使用插件能力

先用 studio docs service document.list-tasks --json 查单个契约。操作、事件、上下文分别用 action、event、context。只把实际用到的完整 ID 加入 consumes，按 permissions 申请最小授权。用 useExtensionActions 请求交互。useExtensionEvent 只通知变化，先读初值，收到通知再读。写入必须带 expectedRevision，冲突后重新核对。用 studio docs types --output studio.generated.d.ts 在临时独立工程验证类型，并测试权限拒绝、只读、停用和重载。

## 思维导图查看器接口

文件插件提供三个查看器。工程目录使用 mindmap，XMind、FreeMind 和 OPML 使用 mindmap.exchange，Markdown 可选 mindmap.markdown。查询目录声明时传入 dir 为 true。打开前检查实际工程类型和访问权限。

在 `consumes` 中只声明实际调用的接口。`files.list-formats`、`files.list-viewers`、`files.detect-format` 和事件 `files.viewers-changed` 默认查单个文件，传 `{ "dir": true }` 查目录。后缀只提供候选。`explorer.list-projects` 需要 `explorer.projects.read`，确认 `projectType` 为 `files:mindmap`，入口是 `map.json`。单个同后缀文件和空目录都不算工程。使用 `files.get-capabilities` 查询声明，能力不授予权限。仅在用户操作时调用 `explorer.open-with`，声明 `explorer.tabs.run` 和 `read`。外部格式先转换为副本再编辑。不要把 `mindmap` 当作插件 ID，也不要直接写类型映射。

```json
{
  "consumes": ["files.detect-format", "files.get-capabilities", "explorer.open-with"],
  "permissions": ["explorer.tabs.run", "read"]
}
```

```tsx
const services = useExtensionServices()
const actions = useExtensionActions()
const inspectFolder = () => services.call('files.detect-format', { name: 'Trip.mindmap', dir: true })
const inspectViewer = () => services.call('files.get-capabilities', { owner: 'files', id: 'mindmap' })
const openOutline = () => actions.run('explorer.open-with', {
  path: 'Trip.md', owner: 'files', id: 'mindmap.markdown'
})
```

## 跨 iframe 全局弹窗

将以下字段合并到 `plugin.json`。在深层视图中，从 `@studio/ui` 导入 `GlobalPrompt`，点击后挂载，在 `onConfirm`、`onCancel` 和 `onError` 中卸载。布局显示宿主核实的插件 ID。

```json
{
  "consumes": ["layout.show-prompt"],
  "permissions": ["layout.prompts.run"]
}
```

也可用 `@studio/sdk` 的 `useExtensionActions().run` 调用 `layout.show-prompt`。在组件顶层取得 actions，点击后调用 run。结果包含 `confirmed`、`value` 和 `choice`。取消时 confirmed 为 false，未授权时拒绝请求。确认不授予写入权限。每个插件同时只能有一个请求，默认 60 秒超时。不要传递密码、令牌或受保护原文。用 `studio docs action layout.show-prompt --json` 查看契约。

## 资源创建与转换

声明 resource.types 的 match、create.schema、uiSchema 和 template。工程另用 project.types 校验结构。通过 explorer.preview-create 预演，再用 explorer.create-resource 创建。脑图用 files.get-mindmap 获取节点和版本，写入必须带 expectedRevision。 在 consumes 逐项声明调用并申请 read 和 write。创建时用 owner:id 指定 type，或以 dir 和路径选取默认项。values 为 JSON 对象字符串。转换须同时声明入口和转换器服务。旧图由用户确认后再调用 files.upgrade-mindmap，传 confirm 和版本。冲突后重新读取，禁止自动覆盖。

`explorer.list-resource-types` 的 `extensions` 包括可打开的后缀，创建范围请看 `createExtensions`。例如 Files 能查看 `.mdx`，Markdown 创建器只注册 `.md`。查询已有路径用 `explorer.resolve-resource`。`useSlotMappings` 按 `slot`、`ctx.item.dir` 和 `type` 区分同后缀映射。`exampleConsumes` 列出运行示例还需声明的服务，不会自动授权。

通过 `explorer.create-file`、`explorer.create-project` 或 `explorer.request-create` 打开统一的「新建文件」。在 `resource.types` 声明表单，由宿主使用 `@studio/ui` 的 `DialogForm` 和 `SchemaForm` 渲染，无需另加菜单。 仅文件模板支持保留自定义后缀，预览和创建时显式传入 `type`, `dir: false`, `useFileName: true` (`explorer.preview-create`, `explorer.create-resource`).

- `explorer.list-resource-types`, `explorer.get-resource-type`, `explorer.resolve-resource`, `explorer.list-creators`, `explorer.get-create-schema`, `explorer.request-create`
- `resource.converters` → `explorer.list-converters`, `explorer.import-resource`, `explorer.export-resource`, `explorer.convert-resource`
- `files.validate-mindmap`, `files.list-topics`, `files.get-topic`, `files.get-topic-path`, `files.search-topics`
- `files.create-topic`, `files.update-topic`, `files.move-topic`, `files.duplicate-topic`, `files.reorder-topics`, `files.delete-topic`, `files.batch-topics`
- `files.active-mindmap`, `files.selected-topic`, `files.mindmap-changed`, `files.topic-selection-changed`, `files.mindmap-view-changed`


```json
{"slot":"resource.types","id":"note","title":"Note","match":{"dir":false,"extensions":[".note"]},"create":{"schema":{"type":"object","required":["title"],"properties":{"title":{"type":"string","maxLength":100}}},"uiSchema":{"title":{"defaultFrom":"name"}},"template":{"$text":"# {title}"}}}
```

创建文本、Markdown 或交互文档时省略 values。脑图从中心主题开始，按版本添加子节点。

```ts
const services = useExtensionServices()
async function create() {
  const input = { type: 'files:mindmap', path: 'Trip.mindmap', values: JSON.stringify({ title: 'Trip' }) }
  const plan = await services.call('explorer.preview-create', input)
  return services.call('explorer.create-resource', input)
}
async function add(project: string) {
  const map = await services.call('files.get-mindmap', { project })
  if (!map.stable) return
  return services.call('files.create-topic', {
    project, expectedRevision: map.revision, parentId: map.topics[0].id, title: 'Plan'
  })
}
```

```sh
studio docs service explorer.get-create-schema --json
studio docs service files.batch-topics --json
studio docs action explorer.request-create --json
studio docs ui SchemaForm --json
```

### 第三方插件与资源表单

用 JSON.parse 解析 explorer.get-create-schema 的返回值，交给 @studio/ui 的 SchemaForm。将表单值序列化到 values。通过 useSlotMappings 读取默认项，只有用户在设置中能更改。创建时指定 type，或用 dir 和 path 匹配默认创建器。

```json
{
  "permissions": [
    "read",
    "write"
  ],
  "consumes": [
    "explorer.get-create-schema",
    "explorer.preview-create",
    "explorer.create-resource",
    "explorer.list-converters",
    "explorer.export-resource",
    "files.export-resource",
    "explorer.import-resource",
    "files.import-resource",
    "files.get-mindmap",
    "files.create-topic"
  ]
}
```


```tsx
import { useState } from 'react'
import { useExtensionServices, useData } from '@studio/sdk'
import { Button, SchemaForm } from '@studio/ui'

function CreateMap() {
  const services = useExtensionServices()
  const [value, setValue] = useState({})
  const type = 'files:mindmap'
  const { data } = useData(async () =>
    JSON.parse(await services.call('explorer.get-create-schema', { type })), [])
  const create = async () => {
    const input = { type, path: 'Trip.mindmap', values: JSON.stringify(value) }
    await services.call('explorer.preview-create', input)
    await services.call('explorer.create-resource', input)
  }
  return data && <><SchemaForm {...data} name="Trip" value={value} onChange={setValue} />
    <Button onClick={create}>Create</Button></>
}
```

### 转换授权与节点版本

在 consumes 同时声明 Explorer 路由和实际转换器服务，用 explorer.list-converters 查询 service。传 converter 可指定提供方。节点写入使用最近一次返回的 revision 作为 expectedRevision。遇到 VERSION_CONFLICT 时重新读取并核对修改。旧图须经用户确认后调用 files.upgrade-mindmap。

```ts
const services = useExtensionServices()
const exportMap = () => services.call('explorer.export-resource', {
  path: 'Trip.mindmap', target: 'Trip.opml', converter: 'files:mindmap.export'
})
const importMap = () => services.call('explorer.import-resource', {
  path: 'Trip.opml', target: 'Copy.mindmap', converter: 'files:mindmap.import'
})
```

- `files.list-converters`, `files.convert-resource`, `files.import-resource`, `files.export-resource`
- `files.focus-topic`, `files.edit-topic`, `files.expand-topic`, `files.collapse-topic`
- `files.set-mindmap-layout`, `files.set-mindmap-connection`, `files.fit-mindmap`, `files.center-mindmap`, `files.undo-mindmap`, `files.redo-mindmap`


## 深层视图中的复杂表单

条件字段、联动校验和多步骤编辑使用插件自己的 `layout.overlay`。在清单里给浮层贡献设置 `surface: "overlay"` 和 `render: true`。在 `provides` 声明 `kind: "action"`、`runtime: "view"`、`visibility: "private"`，让 `id` 和 `command` 同名，并声明对象类型的 `input`、`output`。

深层视图通过 `useOverlayLauncher` 发起请求。浮层视图以同一完整 ID 调用 `useOverlayForm`，有请求时渲染 `@studio/ui` 的 `Modal` 与 `DialogActions`。校验失败保留草稿，成功后调用 `request.submit(result)`。取消或关闭时调用 `request.cancel()`，发起方收到 `null`。异步任务监听 `request.signal`。

**保存自定义表单**

- **插件配置**。在 `exposes.settings` 声明 `profile` 为 `string`、`readwrite`，默认空串。用 `const prefs = usePluginSettings('probe')` 和 `await prefs.snapshot('profile')` 读取值和版本。将原始 `revision` 随表单输入传给浮层，用 `await prefs.set('profile', JSON.stringify(value), revision)` 一次保存所有字段。配置按启动路径隔离，属于公开设置，其他插件需声明相应的 `consumesSettings` 才能访问。只存小型非敏感数据。
- **目录文件**。示例声明 `services` 中的 `list`、`read`、`save` 和 `permissions` 中的 `read`、`write`。通过 `fileSystem(useStudio())` 获取文件接口。新建用 `files.write(path, text)`，更新传入打开时 `files.read(path)` 返回的版本作为第三个参数。保存后重新读取过滤后的文件，校验版本和字段。读取失败时不要当作空文件覆盖。

每次打开都重新读取。保存期间禁用重复提交，确认成功后再调用 `request.submit(result)`。只读、拒绝或版本冲突时保留草稿并提示用户，避免自动覆盖。超时不会撤销已落盘的写入。

同插件私有操作无需 `consumes` 或 `layout.prompts.run`。其他插件即使声明消费也会被拒绝。默认超时 60 秒，按表单需要传入 `{ timeout: 300000 }`。处理 `VIEW_BUSY`、`VIEW_UNAVAILABLE`、`TIMEOUT` 和 `ABORTED`。提交只回传数据，写入仍需单独授权及版本检查。禁止传递受保护原文和凭据。

## 多语言文档

通过 `@studio/sdk` 的 `useTranslation()` 使用英文键，通过 `ui.languages` 注册译文并保留占位符。工程状态和看板列存储 `todo`、`in-progress`、`done`，仅在展示时翻译。框架提供通用的语言偏好、文件访问和服务调度。MDX 入口匹配、跟随语言开关及保存路径由交互文档插件负责。

交互文档插件以 index.mdx 为英文默认入口，在同目录添加 index-zh.mdx 或 index-zh-CN.mdx。设置 → 扩展 → 文档 → 工程设置中的「跟随界面语言」默认开启，依次匹配完整语言、基础语言、默认入口。关闭后始终显示默认入口。插件指定的有效入口优先于 index.json 的 project.entry。例如 docs/home.mdx 对应 docs/home-en.mdx。仅 MDX 自动匹配，不自动翻译。编辑当前显示的实际文件，可通过工程文件树或链接并排打开原文和译文。每个窗口按自身路径和权限读取、保存，自动入口失效也不影响其他文件。各版本共享画布、看板和素材，随工程一起导出。切勿把匹配结果写回清单。

`followDocumentLanguage` = `true` · `documentEntry` · `portable.entryExtensions` = `[".mdx"]`

```json
{
  "permissions": ["read", "project.info.read"],
  "consumes": ["document.list-document-languages", "document.resolve-document-entry"]
}
```

```ts
const api = useExtensionServices()
const project = 'Demo.ax'
const variants = await api.call('document.list-document-languages', { project })
const { base, entry, language, matchedLanguage, following } =
  await api.call('document.resolve-document-entry', { project })
```

关闭跟随后使用默认入口。切换时如有未保存的编辑，画布会等待保存完成。可通过工程文件树或链接并排打开原文和译文。每个窗口按自身路径和权限读取、保存，自动入口失效也不影响其他文件。 画布中用不带 src 的 Program 节点跟随入口。保留默认文件，即使有译文也不能删除。避免同时使用 index-zh-CN.mdx 和 index-zh_CN.mdx，同一语言有多个候选时会跳过该语言。

list-document-languages 在关闭跟随时仍列出可用译文，路径相对于工程。resolve-document-entry 返回当前偏好对应的入口，回退到默认入口时 matchedLanguage 为空字符串。它不代表编辑器当前的保存目标。保存时使用编辑开始时绑定的路径和版本。两个接口只返回元数据，不能读取正文。

## 快捷键

在 contributes.keybindings 声明带本插件前缀的 ID、title、keys 和 scope。全局命令用 global 并在常驻 layout.overlay 中用 useKeybinding 注册。视图命令用 view。用 useShortcutLabel 获取生效组合键，用 useCommandPalette 请求命令面板。通过 @studio/ui 的 QuickList、ShortcutBadge 展示。检查深层 iframe、冲突、停用和权限拒绝。

`studio docs keybindings --json`

主键用 `primary` 或 `keys`，备用键用 `secondary`，例如 `Leader J`。两列共用一次注册。核对当前项目的映射和前缀，避免假设默认按键始终有效。

授权与加密 · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

macOS 仅按用户明确要求执行 `studio app install`。直接启动为空窗口，`studio .` 打开当前目录。

`studio app start --window -w .` 打开独立 WebKit 窗口，`--browser` 使用默认浏览器。`studio app status` 的本机地址可在独立页面打开。

文件插件的 ONLYOFFICE 转换接口仅供内部使用。第三方视图不得调用该接口或转发受保护的预览。

文件插件在内置工作线程加载 SheetJS，在隔离页面渲染 DOCX。不得将工作簿内容或模型地址写入共享快照。

加密配置通过注册的隐私服务按次申请授权。内置插件的私有服务端处理器不向安装包开放。

## 独立扩展与发行工具

运行 `studio extension create vendor --standalone` 只生成两份清单。加 `--ui` 生成根布局示例、公开类型和开发依赖。静态扩展可直接执行 `studio extension build vendor`、`studio extension verify vendor` 和 `studio extension pack vendor`。视图需要先在扩展内安装依赖。组合文件 distribution.json 中的 extensions 列出相对目录。用 `studio distribution dev distribution.json` 在临时目录联调。源码仓库执行 `npm run build:core` 生成独立工具包，离线说明在 studio-core/README.md。签名发行包使用独立可信公钥验证，签名发行包默认无目录启动，支持 `-w 目录`、`--readonly` 和 `--uri studio://vendor/add`。状态按签名者和产品 ID 隔离。

用 `studio extension resolve 目标 --json` 查询地址归属。扩展通过 skill 声明 skill/SKILL.md，用 resources 列出子指南。启用所属扩展后，按需读取 `studio extension skill vendor` 或 `studio extension skill vendor/theme.md`。不要将指南正文写入项目。

运行中的实例支持 `studio file read studio://file/绝对路径`。write 从标准输入读取正文，已有本地文件需传 `--revision`。Core 维护 studio://file，零扩展也执行文件权限、版本和过滤检查。隔离服务在 provides 声明 protocol、resourceOperation、输入输出和 expose。使用 `studio extension call vendor query --stdin` 或 `studio mcp` 调用已授权入口。MCP 仅提供 studio.discover、studio.skill 和 studio.call。

工程类型通过 `project.types` 中的 `tree: true` 选择托管目录，提供者声明 list 操作。视图声明 resource 服务和 read 权限，通过 `useResources().list({project: path})` 读取首层。子节点以 URI 继续展开。声明 acceptsUri 的视图可以用 `useResources().initialUri()` 获取启动地址。

使用 host.mjs 时，导出异步 execute(request, ctx)。可通过 ctx.services.call 调用已声明的一层下游隔离服务。后台空闲五秒后回收，ctx.keepAlive(reason) 返回释放函数。开发模式自动重建源码，清单变更需要重启。

## 外部链接与发行更新

macOS 的 `studio app install` 在应用清单中声明 `studio://`。系统将链接交给该应用后，用户确认才会用全局环境只读打开。外部链接不会选择项目环境。请勿在链接中放置凭据。

使用独立可信公钥执行 `studio distribution install release --output my-app --public-key public.pem`。发行包需要稳定的产品 ID。更新时指定同一目录，运行 `studio distribution run my-app --public-key public.pem`。用 `studio distribution rollback my-app --public-key public.pem` 切回已验证的上一版。切换仅影响后续启动，不恢复用户数据，旧版本保留在安装目录。

扩展可在 `viewDefaults.page` 和 `viewDefaults.resource` 列出自身已公开的普通插槽。每项只接受 `slot` 和可选的布尔字段 `render`。仅未显式声明渲染位置的声明式视图使用这些默认值。

## 安装确认与后台权限

默认发行的八个扩展可以停用、卸载和重新启用。停用前会检查依赖，设置页保留当前布局。移除最后一个布局须在 CLI 明确确认无界面运行。停用保护视图不移除强制文件检查。

连接工作台时，单包安装在图形弹窗中核对来源、权限、摘要与目标环境。离线安装、更新或回退时在本机终端核对。输入主密码即可授权所示计划，仅在已配置验证码时提示输入验证码。CLI 命令默认输出可读英文，预演同样适用。加 `--json` 从标准输出取得单个 JSON 结果；交互授权和后台进度由标准错误输出。指南正文和文件内容保留原有语言，MCP 始终使用 JSON-RPC。密码和验证码输入隐藏。首次使用会提示创建个人隐私库。`--yes` 不能代替验证。运行 `studio --safe-mode` 查询全局验证器状态。在已有本机隐私库且发行组件完好时，可用 `studio --safe-mode restore` 重新验证并恢复已停用或已卸载的全局验证器。

清单默认使用隔离执行。声明 `runtime` 为 `native`、入口为 host.mjs 并请求 `system.native.run` 后，本机代码可取得当前系统账号的文件、进程和网络访问能力。只有信任源码时才授权。只读及 Windows 环境不提供该模式。内置插件依据构建清单校验代码，已安装的签名发行版和签名发行版中的可选原生插件使用已验证产物，第三方安装包复用安装授权。额外源码预览和未安装的独立发行版中的必需原生插件仍需终端确认。

普通视图可通过 `replaces` 指定被替换的提供者 ID，插槽和贡献 ID 保持一致。私有后台服务用 `visibility` 的 `private` 值声明。私有服务不可暴露给 CLI、MCP 或其他扩展。

在 macOS 可执行 `studio distribution app release --output Product.app --public-key public.pem` 生成带运行时的本地签名应用。使用独立的可信公钥。产品可通过 `product.icon` 指定清单同目录下的 icns 文件。应用打包会拒绝必需的本机扩展。签名发行可在 `defaults.optionalNative` 中列出可选的本机扩展 ID。经验证的可选原生插件在可写文件夹中直接可用，用户可撤销权限。公开分发前需自行完成平台签名及公证。

## 签名发行的服务端模块

发行方用 `distribution.json` 的 `servers` 指定扩展 ID，将各自独立的 `server.mjs` 编入运行时。服务声明 `runtime: "server"`，通过公开契约检查调用来源、权限、版本和读写状态。模块可导出 execute、activate 和 verifyInstall。可选的 `verifier` 必须指向其中一个模块。安装候选包不能验证自身。服务端代码具有进程权限，须审查后签名。先用独立工具包和可信公钥验证，再用发行包自己的运行时启动。普通安装和预览不加载这些代码。完整示例见公开工具包 README 的 Product server modules。

## 本地目录与快捷键

扩展用 `externalOpen` 接收已授权的文件打开请求，多个接收者由发行配置 `defaults.fileOpener` 明确选择。扩展可托管工程目录及自有 URI，不能重绑定 file。目录树和文件编辑器可以独立替换。

Core 管理快捷键的注册、作用域、双列继承、冲突和派发。扩展声明 `contributes.keybindings`，通过 `useKeybinding` 注册处理器，通过 `editMapping` 和 `shortcutConflicts` 实现设置界面。修改共享键位需要 `keybindings.settings.write`。跨扩展启动全局命令须由接收者声明 `publicLauncher`。

## 视图授权与嵌入页面

发行组合通过 `defaults.viewGrants` 给编译视图分配权限，例如 `{"shell":["commands.send"],"reader":["commands.receive","protection.viewer"]}`。自定义发行包需要签名。清单自述、同名安装、预览和替换视图都不能取得原实例的授权。
共享状态使用 `state.read`、`state.write`，跨帧命令使用 `commands.send`、`commands.receive`，快捷键提示使用 `shortcuts.hints`，用户活动信号使用 `activity.send`、`activity.receive`，资源导航使用 `resource.links`，写剪贴板使用 `clipboard.write`。
`protection.filter` 和 `protection.viewer` 各自最多指定一个所有者，分别负责受保护视图和接收只读 Blob。两项权限均不授予 AI 解密能力，也不加载服务端代码。发行包服务模块的 `activate` 可返回 `endpoint`、正整数请求字节上限 `requestLimit` 和 `handle(files, body, upload, call)`。只有该模块当前启用的视图可通过 `requestProvider` 调用私有端点。

编译视图自行选择嵌入的 HTTP(S) 页面。先启动本地开发服务器，再在交互文档中使用 `<iframe src="http://127.0.0.1:5173/" title="Game" />`。页面保留自己的来源，不获得 Studio 会话。目标服务器自身的嵌入策略仍生效。文档加载时可以发起网络请求，只打开可信文档。

### 独立构建发行版

所有厂商共用 `studio distribution build distribution.json --sign-key /path/to/private.pem`。默认组合构建后使用 `dist/distribution.json`，其中包含预编译视图（studio.compiled、studio.chunks）和已整理的服务目录（serverRoot）。自定义组合直接指定各扩展源目录。服务端代码具有进程权限，只签署已审查的内容。

在目标平台按每个扩展的锁文件执行 npm ci。构建器将已安装的生产依赖、可用的可选依赖及嵌套版本复制到各自服务私有的 node_modules。构建工具放 devDependencies，运行时编译器放 dependencies，额外服务文件用 studio.serverFiles 列出相对路径。缺失必需包或使用链接依赖时构建失败。文档引用的 three 从文档工程解析。Core 不携带 MDX 编译器和 Three.js。

### 从扩展源码构建产品

每个扩展独立维护 package.json 和 package-lock.json。将 studio.type 设为 plugin，studio.manifest 设为 plugin.json。所有发行方共用源码编译器。可选的 studio.registration 从视图入口默认导出生成插槽，支持分块、已知界面文案翻译和构建时展开 capabilities.mjs。仅构建受信任的源码。开发依赖安装 TypeScript 和 esbuild。若需独立生成工具类样式，设置 studio.styles 为 src 等相对目录，并安装 tailwindcss 和 @tailwindcss/cli 4。

发行方的服务模块使用 @studio/sdk/server。签名产品通过已验证的运行时 CLI 启动。-w 接受文件或目录，--uri 接受 studio:// 地址。单文件以父目录为基准。用 -p PORT 指定运行实例，查询 extension list、info、resolve 和 skill，或对发行成员执行 enable、disable、uninstall。签名成员卸载记录在发行方配置中，保留原签名文件，可再次启用。发行运行时使用 --safe-mode 和 --public-key 检查验证器，追加 restore 在本地终端恢复。

macOS App 和 `studio app start` 无参数启动时恢复最近一次成功接入的可写目录。记录缺失或目录已失效时打开空窗口。显式文件、目录和 URI 优先。单文件、只读访问、普通浏览器和仅在终端启动服务不会覆盖记录。无参数 `studio` 仍打开空窗口，`studio .` 打开当前目录。

npm CLI 和签名 App 共享本机实例发现和最近目录。相同路径与读写模式可复用兼容服务。显式端口、指定扩展环境和开发预览不参与自动匹配。不同签名产品保留独立的发行环境。切换通过一次性凭证连接目标服务，不传递隐私授权。App 服务切离且无人连接约 15 秒后回收，普通空闲超时约 30 分钟。终端服务由启动它的终端管理。使用 `studio app status` 查看路径、端口和实例来源。

macOS 启动器会沿用安装时选择的窗口或浏览器模式打开文件、目录和已确认的链接。`studio app start --window -w PATH` 接受文件或目录。外部 `studio://` 链接需确认并只读打开，忽略项目环境。维护者完成构建后可在已登录的 macOS 图形会话中运行 `npm run test:mac`，需要 Chrome、Xcode 命令行工具及辅助功能权限。验收通过 LaunchServices 定向打开临时应用，不改系统默认关联。

开发模式和 npm 安装版使用编译后的扩展产物。`npm run verify` 依次执行类型检查、集成测试和浏览器测试。完成构建后可用 `npm run test:startup` 单独验证开发模式冷启动与缓存命中、npm 安装版和签名发行版。测试使用隔离目录。

## 命令入口

```text
studio open
studio status
studio doctor
studio update
studio extension store | list | info | skill | resolve | call | run | install | update | enable | disable | uninstall | rollback | create | dev | build | verify | pack | deploy
studio file stat | list | read | write
studio docs sdk | ui | interfaces | slots | services | actions | events | contexts | commands | keybindings | settings | service | action | event | context | types
studio app install | start | status | uninstall
studio distribution dev | build | verify | run | install | rollback | app | command
studio mcp
```

用 `studio --help` 查看入口，按需执行 `studio extension --help`、`studio docs --help` 或 `studio distribution --help`。通过 `studio extension install collection.json` 安装扩展集合，其他操作按集合 ID 自动识别。单个扩展、集合和发行版分别保留各自的回退记录。用 `studio extension run ID COMMAND` 执行发行方绑定的离线命令，用 `studio extension call ID SERVICE` 请求在线服务。指南注入只在界面预览确认后开启。

重复执行 `studio .` 或 `npm run dev` 会复用兼容的工作目录服务，输出地址后退出。开发服务和普通启动相互独立。用 `studio status --all --json` 列出实例，用 `-p PORT` 选择实例，或用 `-w DIR` 指定工作目录。只读模式、显式环境和端口会限制复用。单文件启动保持独立。

用 Codex 调试时，执行 `studio open "docs/report.md" --no-open --json`，在内置浏览器打开 `resources[0].url` 并检查实际渲染。顶层 `url` 是工作目录地址。命令可自动启动缺失的服务，不唤起系统浏览器，也不切换已有标签页。链接就绪只说明路径通过校验。链接仅在当前本机实例有效，重启或缓存淘汰后需重新获取，访问时会重新检查权限。省略 `--no-open` 可在工作台中打开或聚焦文件。

用 `useViewLifecycle()` 判断视图可见性。通过 `useQuery({ key, query, files, invalidateOn })` 在同一隔离视图内合并并发读取并复用结果。键应包含所有查询参数，读取时传递提供的 AbortSignal。仅缓存非敏感结果。通过 `useQueryClient().invalidate(prefix)` 手动刷新，使用 `diagnostics()` 查看汇总计数。

提供方在 `provides` 里声明 `kind: "event"`、`runtime: "view"`、命令名、对象输入结构和字符串输出。命令名用于声明，无需额外的宿主进程。写入成功后，所属视图可以调用 `useExtensionEvents().emit('demo.changed', { project })`，上下文使用 `invalidateContext(id)`。订阅方须在 `consumes` 声明完整 ID 并具有所需权限。宿主校验双方安装身份与输入，仅向匹配的订阅方发送不含原文的变化标记。多次变化可合并。使用 `useExtensionEvent` 时单独读取初值，也可为查询指定 `invalidateOn: [{ id: 'demo.changed', input: { project } }]`。订阅不会启动原生进程。
