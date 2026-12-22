---
name: studio-plugin-dev
description: 开发、调试和打包 Studio 插件，注册插槽贡献并验证权限。
---

# 插件开发

在根目录 `AGENTS.md` 直接按名称和描述匹配任务，匹配后才运行 `studio skill show <id>`。每条描述最多 120 个字符。只把可公开的用途写入技能元数据。索引不含技能正文、安装路径或插件接口清单。`studio skill active --json` 保留作诊断，日常无需预查。

项目选择和取消、技能启停、更新、回退、卸载会重建当前工作目录的有效技能索引。全部停用后保留空标记。请把个人指引写在标记外，区块内部由 Studio 管理。全局环境变更不扫描其他项目。其他已接入项目在下次可写启动时自动刷新已有索引，无需再次执行 `studio init`。未接入、只读、预演和插件预览不写入。内容未变时保留文件时间戳，卸载只移除索引条目，保留项目选择记录。使用显式环境时，刷新和读取应使用相同的环境参数。

在设置的「技能」或「插件」中直接打开扩展，核对类型、来源（官方、社区、自行维护）和安装范围。开发预览与本地部署标为自行维护，普通安装包标为社区。默认合并时同类型同 ID 只列项目版本，检查被覆盖的全局版本及停用后不回退。技能正文可直接预览，接入和选择在该技能详情完成。插件开关作用于所属环境。标签不授予信任。

workspace.canvas 和 workspace.difference 均为标签栏下的单视图插槽，不提供文件内容。替代视图按自身权限查询标签和文件。

用 `item.fragment` 定位标题，用 `item.navigationId` 区分重复跳转。两者都不持久化。内置链接转发仅供官方视图使用。

## 选择开发和交付方式

- 个人使用选 `--global`，源码在 `~/.studio/development/plugins/<id>/`。当前项目使用选 `--local`，源码在工作空间根目录的 `./.studio/development/plugins/<id>/`。按用户指定的范围执行，不能因为项目内已有同名插件而自行切换环境。
- 本地插件从工作空间根目录执行下列示例。个人插件把所有 `--local` 换成 `--global`，并把 npm 的目录改成 `~/.studio/development/plugins/outline`。已有源码时跳过创建，dev 和 deploy 可直接指定 `./目录`。
- 先核对源码、依赖、权限、服务和目标目录。预演校验清单、必需插件和入口路径，不运行构建。不要把安装目录当作源码。确认信任后才能用 `--yes` 运行构建。预览有实际工作空间权限，用虚构文件测试。用户只要求开发或预览时，不执行部署。

```sh
studio plugin create outline --local
npm --prefix ./.studio/development/plugins/outline install
studio plugin dev outline --local --dry-run
studio plugin dev outline --local --yes
# Ctrl+C
npm --prefix ./.studio/development/plugins/outline run typecheck
studio plugin deploy outline --local --dry-run
studio plugin deploy outline --local --yes
studio plugin info outline --local
```

检查保存、冲突、构建失败后恢复、草稿保护及窄屏显示。权限或服务变更后重新预演并授权。正式更新用 deploy，回退先运行 `studio plugin rollback outline --local --dry-run`。本地交付无需发布。只有用户需要分发时才走下方打包安装流程。

## 实现与分发

1. 写出调用链。确认插槽提供方、贡献 ID、输入上下文、权限执行方、缺失依赖时的行为。先查当前版本 docs/runtime.ai/index-zh.mdx、公开 SDK 和提供方清单。使用独立插件 ID，避免改动官方预设。
2. 从 [命令插件模板](templates/command/plugin.json) 所在目录复制到新目录，替换包名、ID、标题和命令。模板只在用户执行命令时回应。package.json 的 studio.manifest 指向 plugin.json，两处版本一致。按需添加 permissions 和 services。
3. 增加视图时声明 contributes.slots。欢迎卡片使用 dashboard.widgets，设置详情使用 settings.content。替换公开视图时沿用目标 slot 和贡献 id，声明 render 为 true，独立申请权限。React 视图使用 @studio/ui 与 @studio/sdk，声明 entry 和 viewBundle，入口贡献顺序与清单一致。工程插件用 `studio plugin create <id>` 创建，安装开发依赖后用 `studio plugin build <目录>` 构建。通过 project.types、project.templates、resource.views 声明工程，使用 projectFiles 读写与交换。
4. 文件操作走宿主文件服务和过滤器，验证失败即拒绝。不可读取其他插件 DOM、导入内部源码或自行访问磁盘。停用时释放订阅、视图、定时器和任务。
5. 在包目录执行 npm pack --dry-run 核对入口，再执行 npm pack。在临时 HOME 和虚构工作空间运行 studio plugin install ./包名.tgz --local 和 studio doctor --local。检查授权前后、可选依赖缺失、重复启停、卸载恢复和窄屏滚动。发布前检查版本、包内容和权限变化，仅在用户明确要求时发布。

## 按需查询公开契约

先用 `studio plugin interfaces <id> --json` 确认插件状态、提供的插槽和贡献。仅查询所需条目，例如 `studio docs sdk projectFiles --json` 或 `studio docs ui Button --json`。在设置的「通用 → 帮助文档」查看示例。

提供方在 exposes.slots 声明上下文并实际渲染 Slot。services 申请宿主能力，provides 声明 host 命令与 input/output，调用方声明 consumes 后用 useExtensionServices().call。公开参数限非敏感标量，通过 exposes.settings 定义，跨插件在 consumesSettings 按 owner.key:read 或 :write 分别申请。用 usePluginSettings 读后写，清理订阅，验证停用、未授权、冲突和只读。对照设置页底部开发者接口与实际调用。

编译视图通过 `pluginStorage(useStudio(), area)` 使用插件独享的配置、缓存和持久数据。位置及身份由宿主决定，不存凭据或已还原的内容。

`config | cache | data` · `services: ["pluginStorage"]` · `permissions: ["plugin.storage.read", "plugin.storage.write"]` · `studio docs sdk pluginStorage --json`

## 独占插槽与查看器

独立工程由 `project.types` 识别，`presentation` 默认是 `package`。空间将它显示为一个资源，快速打开可选中工程，普通搜索不进入内部。需要显示子项的工程声明 `folder`。两者都保留 `dir: true`。右键「以文件夹方式打开」只改变当前标签页。未识别的目录仍可浏览，受保护资源仍受文件服务限制。

空间通过 `resource.views` 提供基础文本编辑器和目录浏览器。用 `condition` 仅限定 `item.dir` 来注册通用视图。用 `match.dir` 和 `match.extensions` 注册指定后缀。临时选择、后缀默认项、匹配后缀的自动视图、通用默认项、通用自动视图依次生效。同一范围内按角色和顺序选择，空间使用 `fallback`。设置 → 通用 → 文件类型映射中的「所有文件」「所有目录」分别保留通用默认项。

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
studio plugin slots workspace --json
studio plugin interfaces files --json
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

### .ai 工程与任务状态

工程状态只写入 `studio.json` 的 `status`，新建、设置和卡片共用这一值。固定三列的任务状态由 `column` 单独记录。移动任务不改变工程状态。

`todo` · `in-progress` · `done`

看板以固定列 ID 为准，列名和完成标记不会覆盖它。工程状态无法识别时，卡片和 SDK 读取返回默认状态，不改写文件。保存工程设置前须明确选择有效状态。

读取 `interactive-document.get-board` 需要同时声明 `project.tasks.read` 和 `project.info.read`。返回的 status 是工程状态，revision 只用于看板写入。修改工程状态应使用 get-project-status 返回的版本。

只查任务时用 `list-tasks` 或 `get-board-summary`，仅需 `project.tasks.read`。写任务另需 `project.tasks.write`，改工程状态需要 `project.info.read` 和 `project.info.write`。先读初值，再分别订阅工程和看板变化，收到通知后重读。删除时在当前看板请求确认，返回 true 只表示已受理。取消不会删除，确认后用 `get-task` 核对。

```tsx
useExtensionEvent('interactive-document.status-changed', refreshStatus, onError, { project })
useExtensionEvent('interactive-document.board-changed', refreshTasks, onError, { project })
const actions = useExtensionActions()
const requestDelete = () => actions.run('interactive-document.delete-task', {
  path: project, id, expectedRevision: board.revision,
})
```

## 按需使用插件能力

先用 studio docs service interactive-document.list-tasks --json 查单个契约。操作、事件、上下文分别用 action、event、context。只把实际用到的完整 ID 加入 consumes，按 permissions 申请最小授权。用 useExtensionActions 请求交互。useExtensionEvent 只通知变化，先读初值，收到通知再读。写入必须带 expectedRevision，冲突后重新核对。用 studio docs types --output studio.generated.d.ts 在临时独立工程验证类型，并测试权限拒绝、只读、停用和重载。

## 思维导图查看器接口

文件插件提供三个查看器。工程目录使用 mindmap，XMind、FreeMind 和 OPML 使用 mindmap.exchange，Markdown 可选 mindmap.markdown。查询目录声明时传入 dir 为 true。打开前检查实际工程类型和访问权限。

在 `consumes` 中只声明实际调用的接口。`files.list-formats`、`files.list-viewers`、`files.detect-format` 和事件 `files.viewers-changed` 默认查单个文件，传 `{ "dir": true }` 查目录。后缀只提供候选。`workspace.list-projects` 需要 `workspace.projects.read`，确认 `projectType` 为 `files:mindmap`，入口是 `map.json`。单个同后缀文件和空目录都不算工程。使用 `files.get-capabilities` 查询声明，能力不授予权限。仅在用户操作时调用 `workspace.open-with`，声明 `workspace.tabs.run` 和 `read`。外部格式先转换为副本再编辑。不要把 `mindmap` 当作插件 ID，也不要直接写类型映射。

```json
{
  "consumes": ["files.detect-format", "files.get-capabilities", "workspace.open-with"],
  "permissions": ["workspace.tabs.run", "read"]
}
```

```tsx
const services = useExtensionServices()
const actions = useExtensionActions()
const inspectFolder = () => services.call('files.detect-format', { name: 'Trip.mindmap', dir: true })
const inspectViewer = () => services.call('files.get-capabilities', { owner: 'files', id: 'mindmap' })
const openOutline = () => actions.run('workspace.open-with', {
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

声明 resource.types 的 match、create.schema、uiSchema 和 template。工程另用 project.types 校验结构。通过 workspace.preview-create 预演，再用 workspace.create-resource 创建。脑图用 files.get-mindmap 获取节点和版本，写入必须带 expectedRevision。 在 consumes 逐项声明调用并申请 read 和 write。创建时用 owner:id 指定 type，或以 dir 和路径选取默认项。values 为 JSON 对象字符串。转换须同时声明入口和转换器服务。旧图由用户确认后再调用 files.upgrade-mindmap，传 confirm 和版本。冲突后重新读取，禁止自动覆盖。

`workspace.list-resource-types` 的 `extensions` 包括可打开的后缀，创建范围请看 `createExtensions`。例如 Files 能查看 `.mdx`，Markdown 创建器只注册 `.md`。查询已有路径用 `workspace.resolve-resource`。`useSlotMappings` 按 `slot`、`ctx.item.dir` 和 `type` 区分同后缀映射。`exampleConsumes` 列出运行示例还需声明的服务，不会自动授权。

通过 `workspace.create-file`、`workspace.create-project` 或 `workspace.request-create` 打开统一的「新建文件」。在 `resource.types` 声明表单，由宿主使用 `@studio/ui` 的 `DialogForm` 和 `SchemaForm` 渲染，无需另加菜单。 仅文件模板支持保留自定义后缀，预览和创建时显式传入 `type`, `dir: false`, `useFileName: true` (`workspace.preview-create`, `workspace.create-resource`).

- `workspace.list-resource-types`, `workspace.get-resource-type`, `workspace.resolve-resource`, `workspace.list-creators`, `workspace.get-create-schema`, `workspace.request-create`
- `resource.converters` → `workspace.list-converters`, `workspace.import-resource`, `workspace.export-resource`, `workspace.convert-resource`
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
  const plan = await services.call('workspace.preview-create', input)
  return services.call('workspace.create-resource', input)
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
studio docs service workspace.get-create-schema --json
studio docs service files.batch-topics --json
studio docs action workspace.request-create --json
studio docs ui SchemaForm --json
```

### 第三方插件与资源表单

用 JSON.parse 解析 workspace.get-create-schema 的返回值，交给 @studio/ui 的 SchemaForm。将表单值序列化到 values。通过 useSlotMappings 读取默认项，只有用户在设置中能更改。创建时指定 type，或用 dir 和 path 匹配默认创建器。

```json
{
  "permissions": [
    "read",
    "write"
  ],
  "consumes": [
    "workspace.get-create-schema",
    "workspace.preview-create",
    "workspace.create-resource",
    "workspace.list-converters",
    "workspace.export-resource",
    "files.export-resource",
    "workspace.import-resource",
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
    JSON.parse(await services.call('workspace.get-create-schema', { type })), [])
  const create = async () => {
    const input = { type, path: 'Trip.mindmap', values: JSON.stringify(value) }
    await services.call('workspace.preview-create', input)
    await services.call('workspace.create-resource', input)
  }
  return data && <><SchemaForm {...data} name="Trip" value={value} onChange={setValue} />
    <Button onClick={create}>Create</Button></>
}
```

### 转换授权与节点版本

在 consumes 同时声明 Workspace 路由和实际转换器服务，用 workspace.list-converters 查询 service。传 converter 可指定提供方。节点写入使用最近一次返回的 revision 作为 expectedRevision。遇到 VERSION_CONFLICT 时重新读取并核对修改。旧图须经用户确认后调用 files.upgrade-mindmap。

```ts
const services = useExtensionServices()
const exportMap = () => services.call('workspace.export-resource', {
  path: 'Trip.mindmap', target: 'Trip.opml', converter: 'files:mindmap.export'
})
const importMap = () => services.call('workspace.import-resource', {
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

- **插件配置**。在 `exposes.settings` 声明 `profile` 为 `string`、`readwrite`，默认空串。用 `const prefs = usePluginSettings('probe')` 和 `await prefs.snapshot('profile')` 读取值和版本。将原始 `revision` 随表单输入传给浮层，用 `await prefs.set('profile', JSON.stringify(value), revision)` 一次保存所有字段。配置按工作空间隔离，属于公开设置，其他插件需声明相应的 `consumesSettings` 才能访问。只存小型非敏感数据。
- **工作空间文件**。示例声明 `services` 中的 `list`、`read`、`save` 和 `permissions` 中的 `read`、`write`。通过 `workspaceFiles(useStudio())` 获取文件接口。新建用 `files.write(path, text)`，更新传入打开时 `files.read(path)` 返回的版本作为第三个参数。保存后重新读取过滤后的文件，校验版本和字段。读取失败时不要当作空文件覆盖。

每次打开都重新读取。保存期间禁用重复提交，确认成功后再调用 `request.submit(result)`。只读、拒绝或版本冲突时保留草稿并提示用户，避免自动覆盖。超时不会撤销已落盘的写入。

同插件私有操作无需 `consumes` 或 `layout.prompts.run`。其他插件即使声明消费也会被拒绝。默认超时 60 秒，按表单需要传入 `{ timeout: 300000 }`。处理 `VIEW_BUSY`、`VIEW_UNAVAILABLE`、`TIMEOUT` 和 `ABORTED`。提交只回传数据，写入仍需单独授权及版本检查。禁止传递受保护原文和凭据。

## 多语言文档

通过 `@studio/sdk` 的 `useTranslation()` 使用英文键，通过 `ui.languages` 注册译文并保留占位符。工程状态和看板列存储 `todo`、`in-progress`、`done`，仅在展示时翻译。框架提供通用的语言偏好、文件访问和服务调度。MDX 入口匹配、跟随语言开关及保存路径由交互文档插件负责。

交互文档插件以 index.mdx 为英文默认入口，在同目录添加 index-zh.mdx 或 index-zh-CN.mdx。设置 → 插件 → 文档 → 工程设置中的「跟随界面语言」默认开启，依次匹配完整语言、基础语言、默认入口。关闭后始终显示默认入口。插件指定的有效入口优先于 studio.json 的 entry。例如 docs/home.mdx 对应 docs/home-en.mdx。仅 MDX 自动匹配，不自动翻译。编辑当前显示的实际文件，可通过工程文件树或链接并排打开原文和译文。每个窗口按自身路径和权限读取、保存，自动入口失效也不影响其他文件。各版本共享画布、看板和素材，随工程一起导出。切勿把匹配结果写回清单。

`followDocumentLanguage` = `true` · `documentEntry` · `portable.entryExtensions` = `[".mdx"]`

```json
{
  "permissions": ["read", "project.info.read"],
  "consumes": ["interactive-document.list-document-languages", "interactive-document.resolve-document-entry"]
}
```

```ts
const api = useExtensionServices()
const project = 'Demo.ai'
const variants = await api.call('interactive-document.list-document-languages', { project })
const { base, entry, language, matchedLanguage, following } =
  await api.call('interactive-document.resolve-document-entry', { project })
```

关闭跟随后使用默认入口。切换时如有未保存的编辑，画布会等待保存完成。可通过工程文件树或链接并排打开原文和译文。每个窗口按自身路径和权限读取、保存，自动入口失效也不影响其他文件。 画布中用不带 src 的 Program 节点跟随入口。保留默认文件，即使有译文也不能删除。避免同时使用 index-zh-CN.mdx 和 index-zh_CN.mdx，同一语言有多个候选时会跳过该语言。

list-document-languages 在关闭跟随时仍列出可用译文，路径相对于工程。resolve-document-entry 返回当前偏好对应的入口，回退到默认入口时 matchedLanguage 为空字符串。它不代表编辑器当前的保存目标。保存时使用编辑开始时绑定的路径和版本。两个接口只返回元数据，不能读取正文。

## 快捷键

在 contributes.keybindings 声明带本插件前缀的 ID、title、keys 和 scope。全局命令用 global 并在常驻 layout.overlay 中用 useKeybinding 注册。视图命令用 view。用 useShortcutLabel 获取生效组合键，用 useCommandPalette 请求命令面板。通过 @studio/ui 的 QuickList、ShortcutBadge 展示。检查深层 iframe、冲突、停用和权限拒绝。

`studio docs keybindings --json`

主键用 `primary` 或 `keys`，备用键用 `secondary`，例如 `Leader J`。两列共用一次注册。核对当前项目的映射和前缀，避免假设默认按键始终有效。

授权与加密 · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

macOS 仅按用户明确要求执行 `studio app install`。首次启动或默认目录失效时选择可写目录。`studio` 只登记终端空间，在侧栏手动切换。测试用 `--no-open`。

`studio app start --window -w .` 打开独立 WebKit 窗口，`--browser` 使用默认浏览器。`studio app status` 的本机地址可在独立页面打开。

文件插件的 ONLYOFFICE 转换接口仅供内部使用。第三方视图不得调用该接口或转发受保护的预览。

文件插件在内置工作线程加载 SheetJS，在隔离页面渲染 DOCX。不得将工作簿内容或模型地址写入共享快照。

加密配置通过注册的隐私服务按次申请授权。内置插件的私有服务端处理器不向安装包开放。
