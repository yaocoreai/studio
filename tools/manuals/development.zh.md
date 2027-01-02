---
name: studio-development
description: 开发、调试和打包 Studio 插件，注册插槽贡献并验证权限。
---

# 插件开发

开发自定义文件或带后缀的目录格式时，运行 `studio extension skill studio/custom-formats.md`，按需读取完整解析器、编辑、保存和版本冲突处理示例。

桌面完整版内置 Node.js、React、React DOM、TypeScript、esbuild 和 SDK 类型声明，无需检查系统 Node.js。npm 版按需安装开发工具。用 `studio extension toolchain --dry-run --json` 检查状态。若为 `missing`，在可信目录运行一次 `studio extension toolchain`，从配置的 npm 源下载指定版本到用户共享缓存，不修改项目。已有项目优先使用本地依赖，额外的库请在项目内安装。

使用 npm 版时，在启动 Studio 前运行 `node --version` 和 `npm --version`。按需独立版在准备缺失的工具前执行这两项检查。如果检测不到任一命令，或 Node.js 低于 24，建议从 Node.js 官网 <https://nodejs.org/> 安装带 npm 的 Node.js 24 或更高版本。重新打开终端并再次检查，仍找不到命令时请检查 PATH。

独立发行版在 distribution.json 中设置 `"toolchain": "bundled"`（默认，支持离线开发）或 `"toolchain": "on-demand"`（精简运行时）。两者均含 SDK。状态 `bundled` 表示已内置，`ready` 表示缓存已就绪。用 npm 版构建内置工具的发行版前，请先准备工具链。

## 从一句需求到可用的标签页

1. 在目标目录执行 `studio status --json` 和 `studio extension list --sources --json`，同时检查项目里的已有源码。复用源码，别编辑安装产物。需要时运行 `studio .` 并保持服务运行。 若状态为 unverified，终端可能无法连接本机服务，不要重复启动。可用桌面内置浏览器确认候选地址对应的项目。源码开发和本地部署可以独立进行。
2. 独立标签页优先用 `studio extension create brief --tab --json`。只创建一次，编辑返回目录里的 index.ts。轻量模板已配好导航和内容，不需要安装依赖。按需在 package.json 中声明权限。只读日报可用 read 权限、read 和 watch 服务，调用 sdk.request('read', {path:'daily.md'}, signal)，用 sdk.watchFiles 监听变化，卸载时取消订阅。需要 React 组件时可用 `studio extension create brief --project --json`，将目录查看器改为标签页并审核构建依赖。
3. 回到原工作目录执行 `studio extension deploy ./brief --dry-run --json`。先解决 missingBuildModules。approval 为 directory 时，直接执行 `studio extension deploy ./brief --json`，无需 --yes 或重复确认。为 review 时，核对来源和权限。用户可在工作台指南预览中一次开启「信任本地插件构建」。不要替用户开启信任，不要用 --yes 绕过复核。部署失败后先检查原页面，修复源码再部署。需要恢复时可重新部署上次可用的源码。
4. 刷新项目地址，打开标签页并独立对账。在临时数据上测试筛选、重复记录、错误记录、文件变化、窄屏与刷新。列出通过项与未验证项。不要用真实业务数据做写入测试。

<!-- philosophy -->

## 先确定运行范围

用 `stu .` 浏览当前目录，用 `stu client start` 启动所选个人客户端。用 `stu client list` 查看客户端，用 `stu client use ID` 选择。官方 Launcher 单独保存目录。用 `stu launcher list` 查已保存目录，用 `stu status --all --json` 查运行中的会话。用 `stu run NAME` 执行项目脚本。 用 `stu .` 打开目录，在同目录运行 `stu proxy list`。用 `npm run dev` 单独启动服务。预览优先使用项目依赖，不自动安装。

项目包在 package.json 的 studio.plugins 中声明，用 `stu list --json` 核对。先用 `studio extension list --sources --json` 查找并复用已有源码。源码由用户目录托管时运行 `stu extension create ID --local --json`，按返回的 source 路径编辑。部署状态由 CLI 保存在用户目录。原生客户端只能按用户范围注册。执行前审核原生代码，客户端授权用 `stu client revoke ID` 撤销，目录信任用 `stu trust revoke .` 撤销。

## 目录和项目插件

在任意目录运行 `studio .` 即可浏览文件。已有命令直接用 `studio run dev` 执行。项目专属能力写在 package.json 的 `studio` 字段中。游戏、调试台和普通网页应保留独立运行入口。

项目命令以当前目录为准。请在目标 package.json 所在目录执行。缺少脚本或插件时不会向上查找。重复打开已运行的兼容会话会复用已加载的插件，修改插件源码后重启会话生效。

```json
{
  "name": "example",
  "scripts": {"dev": "node tools/server.mjs"},
  "studio": {
    "plugins": ["./tools/outline"]
  }
}
```


使用 `studio update ID` 更新一个来源，`studio update --plugins` 更新全部声明。静态应用的入口应放在独立的公开目录内，例如 `reports/index.html`，目录内所有非隐藏文件均可访问。

用 `studio install` 恢复项目声明，`studio link ./tools/outline` 引用源码，`studio install -g SOURCE` 安装个人插件。来源可以是 npm、GitHub 或本地目录。先检查源码和构建依赖。只有当目录当前和将来的原生代码都可以使用你的系统权限时才执行 `studio trust .`。用 `studio trust revoke .` 撤销。更改插件来源后重新启动宿主。远程描述文件不能授予程序执行权。

插件直接使用 npm 包名、版本及 `studio` 对象。对象内声明 `type` 为 `plugin`、`id`、`apiVersion` 为 1、入口、插槽及权限。用 `cli.executable`、`cli.commands` 和可选的 `cli.passthrough` 声明自定义命令。使用 `studio list --json` 和 `studio info ID --json` 查询。外部启动的服务由原启动者管理。

## 资源地址和挂载

普通文件使用系统路径。 `studio://file/` 始终指向本地文件。 `studio://resource/Users/demo/server.ftp!/repo.ghrepo!/docs/guide.md` 在每个 `!/` 标记处切换资源来源。文件名中的感叹号编码为 %21。通过 `studio resolve URI --json` 或 `studio resolve ../guide.md --base URI --json` 解析。写回使用原始 URI 和 revision。提供方缺失时禁止回退到同名本地文件。

可信项目插件可声明 `mount`，指定 extension、config、version、required 和 entry。模块导出异步 `mount({config, sourceUri})`，返回稳定 identity、list、read 和可选 write。列表返回直接子项的 name 和 dir。读取返回 text 和 revision。写入时提供方必须原子校验版本。引用继承当前来源。不得在地址、描述文件或日志中写入凭据。

纯声明插件可用 `contractNamespace` 指定命名空间并发布 `contracts`。实现者在 provides 中声明 implements，强依赖用 requires，可选能力用 consumes。资源契约的 kind 为 resource，资源类型在 project.types 或 resource.types 中声明 resourceCapabilities。隐私采用 privacy.resource 并拆分加密、授权、传输、秘密管理和对话框分组。通过 `studio contract list` 查看。丢失提供方时必须继续保护已有数据。

仅声明 `contracts` 的插件归入「设置 → 通用 → 插件契约」。只向一种外观插槽（`ui.languages`, `ui.themes`, `ui.icons`, `ui.fonts`）贡献内容的插件归入「外观 → 外观扩展」。同一插槽的多条声明计为一个包。可附带 Skill 和资源文件，无需约定名称或声明显示开关。包含设置、执行入口或混合功能的插件保留独立菜单。已安装的包即使停用，也可通过搜索或向 `layout.open-settings` 传入 `pluginId` 打开详情。

默认预设中的每个插件都要在 `package.json` 中填写 `studio.description`，第三方插件可选。用一句简短的英文说明用户能做什么，并以英文原句为键，在包括英语在内的所有内置语言包中提供译文。中文建议 15～35 字。设置菜单提示、搜索和插件详情共用这份描述。操作步骤写入指南，AI 技能摘要单独维护。

构建和开发日志默认使用英文。运行 `npm run dev` 或 `studio .`，在资源管理器中打开 `.git`。在可写文件夹中，内置「Git 版本控制」插件直接可用。可在「设置 → Git 版本控制」中撤销或恢复工作进程的执行权限。

`npm run dev` 在终端输出本地地址，默认不打开浏览器。按 Ctrl+C 停止服务。关闭浏览器标签页会保留终端开发服务。npm 意外退出时，启动器会停止本次构建和服务子进程。源码变更通过文件系统通知检测，每 30 秒补查一次。通知不可用时回退到轮询。

`@studio/sdk` · `@studio/sdk/server` · `parseResourceRange(uri)` · `formatResourceRange(uri, range)` · `readTextRange(text, range)` · `replaceTextRange(text, range, replacement)`

将每棵树独立的 `useTreeSelection(scope, drop)` 传给 `FileTree.selection`。`dragFiles` 和 `droppedFiles` 只传递路径及来源范围，接收方必须重新校验。`explorer.request-file-operation` 接收 paths、operation（copy、move、delete）和可选 target，需要 read 和 write。仅用户确认且全部完成时成功。`explorer.add-favorites` 需要 explorer.favorites.write 和 read。两者均要求声明 consumes，限 1–32 项。

`@studio/sdk` → `resourceAddress`, `fileSelection`, `aiInstructions`. `@studio/ui` → `ResourceStatus`, `ResourceProperties`, `resourceCopyActions`, `menuGroups`. Explorer → `file.menu`, `folder.menu`, `project.menu`, `resource.menu`, `resource.properties`. Files → `file.status`.

通过 `@studio/ui` 使用 Button、IconButton 和 Input。右键菜单用 `MoreMenu` 的 context 模式，悬停提示用 `ActionTooltip`，行内提示用 `InlineMessage` 的 alert 或 status 类型，折叠区用 `Disclosure`。菜单中的 `pickFiles` 只返回用户选择的文件。`downloadFile` 仅接收已准备好的 Blob 或数据地址，扩展负责权限与导出检查。

弹出层统一使用 `@studio/ui`。对话框使用 `Modal`、`DialogForm` 或 `ConfirmDialog`。侧栏使用 `Sheet`，传入 title、open、onOpenChange，可用 side 选择 left 或 right。抽屉使用 `Shadcn.Drawer`。锚定面板使用 `PopoverPanel`，非交互提示使用 `StatusOverlay`。短消息通过 `useStudio().notice` 由布局的 `NoticeHost` 展示。

通过 `settings.content` 提供设置页时，用 `@studio/ui` 的 `PreferenceGroup` 分组，`PreferenceRow` 排列标签、说明与控件，布尔选项使用 `PreferenceSwitch`。可选的 `description` 随标签显示。为输入框指定与 `htmlFor` 对应的 ID。

只有同时声明 `skill` 和 `proactiveSkill: true` 的插件才会出现在「AI 技能」中。各启用扩展的设置仍提供操作指南和子指南。扩展在 SKILL.md 的 YAML 文件头用单行 description 描述用途，最多 200 个字符，勿含控制字符、反引号或尖括号。无有效摘要仍可浏览。布局通过 manage 授权的 `connectDiscovery` 调用 inspect 查看目录和托管区，dismiss 记住拒绝，preview 提交 id 和 enabled，apply 再提交相同参数、token 和 confirmed 为 true。服务端重新检查文件版本与待写内容。正文通过 `skillText` 按需读取。扩展指南跟随扩展启停。编写指南时运行 `studio extension skill studio/skill.md`。

请把个人指引保留在标记外。安装、升级或切换扩展不会增加指引长度。


explorer.canvas 和 explorer.difference 均为标签栏下的单视图插槽，不提供文件内容。替代视图按自身权限查询标签和文件。

用 `item.fragment` 定位标题，用 `item.navigationId` 区分重复跳转。两者都不持久化。

在 `project.types` 声明 `linkFiles: true` 可在工程画布中接收指向文件的链接。资源插件通过文件服务识别所属工程，传入临时的 `item.linkedFile` 和本次跳转的 `item.navigationId`。用目标文件的 fragment 定位标题。不要将跳转信息写入标签或工程文件。缺失、受阻或受保护的目标不会打开。

<!-- include plugin-development | 跨视图弹出层 -->

<!-- include plugin-development | 轻提示 -->

## UI 设计范式

使用 `@studio/ui` 和主题变量。在「外观」启用「显示组件中心」，打开「组件中心 → 设计范式」。按下列示例名搜索，用 `studio docs ui PreferenceRow --json` 核对实际参数。

- `SettingsExample`。在 `settings.content` 用 `PreferenceGroup` 组织相关设置。适用范围写入 `description`，补充脚注用 `footer`。开关用 `PreferenceSwitch`。在 `PreferenceRow` 左侧放名称和说明，右侧放控件。密集列表用 `compact`，间距和换行交给组件。
- `ResultsExample`。请求中用 `LoadingState`，失败用 `ErrorState` 并提供恢复操作，成功且无数据才用 `EmptyState`。在 `Disclosure` 中用 `compact`。区域提示用 `ViewState`，字段反馈用 `InlineMessage`。卸载时取消未完成的工作。
- 用 `TagInput` 编辑逗号分隔的名称。通过 `value` 和 `onChange` 绑定字符串草稿，包含尚未确认的输入。回车、逗号和多行粘贴可生成标签。保存前校验完整草稿。
- `ActionsExample`。`Button` 的主操作用 `primary`，独立测试或重置用 `outline`，工具栏辅助操作用 `ghost`。为 `IconButton` 提供可读标签。破坏性操作使用 `ConfirmDialog` 确认。不要只靠悬停或颜色表达含义。窄行中的独立按钮可用 `<Button variant="outline" wrap>` 允许较长的译文换行。

可见文案放进语言资源。检查键盘导航、焦点返回、窄屏、深浅主题、只读和缺少提供方的状态。

## 高级组件

在组件中心点击卡片标题进入 MDX 详情页。高级组件分组展示 `@studio/ui` 的 `AppTable`（别名 `DataTable`）、`AppForm`（`Form`）和 `AppDataView`（`DataView`）。示例使用本地数据，扩展负责权限检查、请求、持久化和校验。 使用稳定的 getRowId。通过 filterForm.query 管理筛选，或提供 navigation.search 和 navigation.replace 同步查询字符串。仅在受信任的注册式扩展构建时编译导入的 MDX，扩展需声明 @mdx-js/mdx。请勿将用户文档作为组件代码导入。

AppForm 按表单自身宽度排版，默认在 40rem 以下显示一列，达到 40rem 后显示两列。layout.columns 和 columnSpan 的 sm 至 2xl 断点依次为 40、48、64、80、96rem。显式指定数字时列数固定。标准控件默认高 32px、字号 14px，紧凑模式下高 28px、字号 13px。

## 实现与分发

1. 写出调用链。确认插槽提供方、贡献 ID、输入上下文、权限执行方、缺失依赖时的行为。先查当前版本 docs/runtime.mx/zh-CN.mdx、公开 SDK 和提供方清单。使用独立插件 ID，避免改动官方预设。
2. 从 [命令插件模板](templates/command/package.json) 所在目录复制到新目录，替换包名、ID、标题和命令。模板只在用户执行命令时回应。在 package.json 顶层声明 name 和 version，在 studio 对象内声明插件字段。按需添加 permissions 和 services。
3. 增加视图时声明 contributes.slots。欢迎卡片使用 dashboard.widgets，设置详情使用 settings.content。替换公开视图时沿用目标 slot 和贡献 id，声明 render 为 true，独立申请权限。React 视图使用 @studio/ui 与 @studio/sdk，声明 entry 和 viewBundle，入口贡献顺序与清单一致。工程插件用 `studio extension create <id>` 创建，直接用 `studio extension build <目录>` 构建。通过 project.types、project.templates、resource.views 声明工程，使用 projectFiles 读写与交换。
4. 文件操作走宿主文件服务和过滤器，验证失败即拒绝。不可读取其他插件 DOM、导入内部源码或自行访问磁盘。停用时释放订阅、视图、定时器和任务。
5. 在包目录执行 npm pack --dry-run 核对入口，再执行 npm pack。在临时 HOME 和虚构目录运行 studio extension install ./包名.tgz --local 和 studio doctor。检查授权前后、可选依赖缺失、重复启停、卸载恢复和窄屏滚动。发布前检查版本、包内容和权限变化，仅在用户明确要求时发布。


调用 `projectFiles(studio, item.path).list('', signal, { metadata: true })` 可在一次列表请求中获取普通文件的可选字段 `size`（字节）、`modified` 和 `created`（Unix 毫秒）。需要 `read` 权限和 `list` 服务，无需工作台根路径。默认省略这些字段。目录、受保护条目和链接不返回这些信息，文件系统不提供创建时间时省略该字段。时间戳不能代替写入版本。

## 按需查询公开契约

先用 `studio docs interfaces <id> --json` 确认插件状态、提供的插槽和贡献。仅查询所需条目，例如 `studio docs sdk projectFiles --json` 或 `studio docs ui Button --json`。在设置的「通用 → 帮助文档」查看示例。

提供方在 exposes.slots 声明上下文并实际渲染 Slot。services 申请宿主能力，provides 声明 host 命令与 input/output，调用方声明 consumes 后用 useExtensionServices().call。公开参数限非敏感标量，通过 exposes.settings 定义，跨插件在 consumesSettings 按 owner.key:read 或 :write 分别申请。用 usePluginSettings 读后写，清理订阅，验证停用、未授权、冲突和只读。对照设置页底部开发者接口与实际调用。

编译视图通过 `pluginStorage(useStudio(), area)` 使用插件独享的配置、缓存和持久数据。位置及身份由宿主决定，不存凭据或已还原的内容。

`config | cache | data` · `services: ["pluginStorage"]` · `studio docs sdk pluginStorage --json`

## 独占插槽与查看器

独立工程由 `project.types` 识别，`presentation` 默认是 `package`。资源管理器将它显示为一个资源，快速打开可选中工程，普通搜索不进入内部。需要显示子项的工程声明 `folder`。两者都保留 `dir: true`。右键「以目录方式打开」只改变当前标签页。未识别的目录仍可浏览，受保护资源仍受文件服务限制。

资源管理器通过 `resource.views` 提供基础文本编辑器和目录浏览器。用 `condition` 仅限定 `item.dir` 来注册通用视图。用 `match.dir` 和 `match.extensions` 注册指定后缀。临时选择、后缀默认项、匹配后缀的自动视图、通用默认项、通用自动视图依次生效。同一范围内按角色和顺序选择，空间使用 `fallback`。设置 → 通用 → 文件类型映射中的「所有文件」「所有目录」分别保留通用默认项。

先查下方契约。提供方在 `exposes.slots` 声明 `mode: "single"`、`selectable: true` 和 `mapping.keys`（资源用 `["item.dir", "item.ext"]`）。用 `Slot` 挂载，`registry.get` 枚举，`registry.resolve` 解析。多个工具可共存，文件过滤器仍依序执行。

把下面一项加入 `contributes.slots`，入口按相同顺序提供视图。用独立 ID 避免替换官方视图。权限和条件匹配后，临时选择优先于用户默认值，再选官方 primary、扩展 primary、editor、fallback。同级按 order 排序。alternative 只供显式选择或用户设为默认。openWith 可限制菜单候选。

用 `ResourceView` 挂载文件，`resolveViewer` 查询候选。官方文件页只切换预览和编辑，自定义插件可选用 `ViewerSwitcher`。自定义操作仅在用户点击时调用 `requestViewer(owner, id)`。`useSlotMappings` 可查询映射，第三方不能写入默认值。引导用户到「设置 → 通用 → 文件类型映射」。用虚构文件验证未保存时拒绝切换、受保护数据隔离、插件停用回退、恢复关联与重置。

官方文件树和内容导航栏不提供查看器菜单。用一个按钮在预览和编辑之间切换，预览时禁止修改和写入。切换模式不改变类型映射。默认映射更新时，未指定查看器的已打开资源会跟随更新。草稿保存前保留当前视图。用虚构文件验证保存后切换、刷新后保留和重置默认值。

同后缀的文件和目录分别保存默认查看器。资源类别与映射状态可组合筛选。右键工程选择「以目录方式打开」，仅浏览内部文件。在新建文件中选择工程类型即可初始化模板。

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

### CX · 看板任务

CX 在工作台显示未完成的任务。点击画布名打开画布，点击标题定位卡片，选择状态移动任务。完成后任务自动移出列表。

任务状态只由卡片的 `column` 记录。读取 `canvas.get-board` 需要 `project.tasks.read`，写入还需 `project.tasks.write` 和 index.json 的当前版本。订阅看板变化后重新读取，删除后用 `get-task` 确认。

`todo` · `in-progress` · `done`

```tsx
useExtensionEvent('canvas.board-changed', refreshTasks, onError, { project })
const actions = useExtensionActions()
const requestDelete = () => actions.run('canvas.delete-task', {
  path: project, id, expectedRevision: board.revision,
})
```

## 按需使用插件能力

先用 studio docs service canvas.list-tasks --json 查单个契约。操作、事件、上下文分别用 action、event、context。只把实际用到的完整 ID 加入 consumes，按 permissions 申请最小授权。用 useExtensionActions 请求交互。useExtensionEvent 只通知变化，先读初值，收到通知再读。写入必须带 expectedRevision，冲突后重新核对。用 studio docs types --output studio.generated.d.ts 在临时独立工程验证类型，并测试权限拒绝、只读、停用和重载。

<!-- include runtime | 思维导图查看器接口 -->

## 跨 iframe 全局弹窗

将以下字段合并到 `package.json`。在深层视图中，从 `@studio/ui` 导入 `GlobalPrompt`，点击后挂载，在 `onConfirm`、`onCancel` 和 `onError` 中卸载。布局显示宿主核实的插件 ID。

```json
{
  "studio": { "consumes": ["layout.show-prompt"] }
}
```

示例使用默认布局。替换布局时，在 `studio.consumes` 声明实际操作 ID 或带版本的操作契约，再传给 `GlobalPrompt.action` 或 `ViewerSwitcher.settingsAction`。提供方用带插件前缀的命令名挂载 `PromptHost`。

也可用 `@studio/sdk/react` 的 `useExtensionActions().run` 调用 `layout.show-prompt`。在组件顶层取得 actions，点击后调用 run。结果包含 `confirmed`、`value` 和 `choice`。取消时 confirmed 为 false，未声明依赖时宿主拒绝请求。确认不授予写入权限。每个插件同时只能有一个请求，默认 60 秒超时。不要传递密码、令牌或受保护原文。用 `studio docs action layout.show-prompt --json` 查看契约。

## 资源创建与转换

声明 resource.types 的 match、create.schema、uiSchema 和 template。工程另用 project.types 校验结构。通过 explorer.preview-create 预演，再用 explorer.create-resource 创建。思维导图用 files.get-mindmap 获取节点和版本，写入必须带 expectedRevision。 在 consumes 逐项声明调用并申请 read 和 write。创建时用 owner:id 指定 type，或以 dir 和路径选取默认项。values 为 JSON 对象字符串。转换须同时声明入口和转换器服务。旧图由用户确认后再调用 files.upgrade-mindmap，传 confirm 和版本。冲突后重新读取，禁止自动覆盖。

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

创建文本、Markdown 或画布工程时省略 values。思维导图从中心主题开始，按版本添加子节点。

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
import { useExtensionServices, useData } from '@studio/sdk/react'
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

同插件私有操作无需 `consumes`。其他插件即使声明消费也会被拒绝。默认超时 60 秒，按表单需要传入 `{ timeout: 300000 }`。处理 `VIEW_BUSY`、`VIEW_UNAVAILABLE`、`TIMEOUT` 和 `ABORTED`。提交只回传数据，写入仍需单独授权及版本检查。禁止传递受保护原文和凭据。

## 多语言文档

在语言包的 `package.json` 中，把版本号写在顶层，在 `studio.contributes.slots` 声明 `ui.languages`，并在该项的 `messages` 中内嵌词典。第三方语言包可以覆盖 `en` 和 `zh-CN`。

通过 `@studio/sdk/react` 的 `useTranslation()` 使用英文键，通过 `ui.languages` 注册译文并保留占位符。看板列存储 `todo`、`in-progress`、`done`，仅在展示时翻译。框架提供通用的语言偏好、文件访问和服务调度。MX 选择语言版本，文件查看器负责保存到实际源文件。

CX 目录打开后直接进入无限画布，可切换任务看板。首次适配节点范围，再次打开恢复上次位置和缩放。禁止在 CX 内嵌套 CX，包括隔着普通子目录的情况。画布布局和任务共用一份。用 File 节点加载 MX，将 `props.src` 指向 `./Manual.mx`。

在 `Manual.mx/` 中按语言保存普通文件，如 `zh-CN.md`、`en.mdx`。直接编辑文件，使用相对链接，无需配置文件或指定资源目录。优先使用本地手动选择，其次匹配界面语言、同语言同书写体系，最后按文件名选择首个可读的语言文档。CX 和 MX 只识别目录。

<!-- include plugin-development | 界面翻译覆盖检查 -->

## 快捷键

在 contributes.keybindings 声明带本插件前缀的 ID、title、keys 和 scope。全局命令用 global 并在常驻 layout.overlay 中用 useKeybinding 注册。视图命令用 view。用 useShortcutLabel 获取生效组合键，用 useCommandPalette 请求命令面板。通过 @studio/ui 的 QuickList、ShortcutBadge 展示。检查深层 iframe、冲突、停用和权限拒绝。

`studio docs keybindings --json`

主键用 `primary` 或 `keys`，备用键用 `secondary`，例如 `Leader J`。两列共用一次注册。核对当前项目的映射和前缀，避免假设默认按键始终有效。

授权与加密 · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

macOS、Windows 和 Linux 仅按要求运行 `studio launcher install`。裸命令 `stu` 显示帮助。`stu .` 在浏览器打开当前目录，不修改桌面记录。`stu client start` 启动所选客户端。Launcher 首次要求选择工作目录，在设置中选择上次目录、固定目录或每次询问。目录失效时重新选择。移除记录保留文件。

`studio launcher start --window -w .` 打开独立 WebKit 窗口，`--browser` 使用默认浏览器。`studio launcher status` 的本机地址可在独立页面打开。

文件插件的 ONLYOFFICE 转换接口仅供内部使用。第三方视图不得调用该接口或转发受保护的预览。

文件插件在内置工作线程加载 SheetJS，在隔离页面渲染 DOCX。不得将工作簿内容或模型地址写入共享快照。

加密配置通过注册的隐私服务按次申请授权。内置插件的私有服务端处理器不向安装包开放。

## 独立扩展与发行工具

运行 `studio extension create vendor --standalone` 只生成一个包含 studio 字段的 package.json。加 `--ui` 生成根布局示例、公开类型和开发依赖。静态扩展可直接执行 `studio extension build vendor`、`studio extension verify vendor` 和 `studio extension pack vendor`。组合文件 distribution.json 中的 extensions 列出相对目录。用 `studio distribution dev distribution.json` 在临时目录联调。源码仓库执行 `npm run build:core` 生成独立工具包，离线说明在 studio-core/README.md。签名发行包使用独立可信公钥验证，签名发行包默认无目录启动，支持 `-w 目录`、`--readonly` 和 `--uri studio://vendor/add`。状态按签名者和产品 ID 隔离。

用 `studio extension resolve 目标 --json` 查询地址归属。扩展通过 skill 声明 skill/SKILL.md，用 resources 列出子指南。启用所属扩展后，按需读取 `studio extension skill vendor` 或 `studio extension skill vendor/theme.md`。不要将指南正文写入项目。

运行中的实例支持 `studio file read studio://file/绝对路径`。write 从标准输入读取正文，已有本地文件需传 `--revision`。Core 维护 studio://file，零扩展也执行文件权限、版本和过滤检查。隔离服务在 provides 声明 protocol、resourceOperation、输入输出和 expose。使用 `studio extension call vendor query --stdin` 或 `studio mcp` 调用已授权入口。MCP 仅提供 studio.discover、studio.skill 和 studio.call。

工程类型通过 `project.types` 中的 `tree: true` 选择托管目录，提供者声明 list 操作。视图声明 resource 服务和 read 权限，通过 `useResources().list({project: path})` 读取首层。子节点以 URI 继续展开。声明 acceptsUri 的视图可以用 `useResources().initialUri()` 获取启动地址。

使用 host.mjs 时，导出异步 execute(request, ctx)。可通过 ctx.services.call 调用已声明的一层下游隔离服务。后台空闲五秒后回收，ctx.keepAlive(reason) 返回释放函数。开发模式自动重建源码，清单变更需要重启。

<!-- include runtime | 从 GitHub 安装和更新插件 -->

## 外部链接与发行更新

macOS、Windows 和 Linux 仅按要求运行 `studio launcher install`。裸命令 `stu` 显示帮助。`stu .` 在浏览器打开当前目录，不修改桌面记录。`stu client start` 启动所选客户端。Launcher 首次要求选择工作目录，在设置中选择上次目录、固定目录或每次询问。目录失效时重新选择。移除记录保留文件。

使用独立可信公钥执行 `studio distribution install release --output my-app --public-key public.pem`。发行包需要稳定的产品 ID。更新时指定同一目录，运行 `studio distribution run my-app --public-key public.pem`。用 `studio distribution rollback my-app --public-key public.pem` 切回已验证的上一版。切换仅影响后续启动，不恢复用户数据，旧版本保留在安装目录。

扩展可在 `viewDefaults.page` 和 `viewDefaults.resource` 列出自身已公开的普通插槽。每项只接受 `slot` 和可选的布尔字段 `render`。仅未显式声明渲染位置的声明式视图使用这些默认值。

<!-- include security | 安装确认与后台权限 -->

<!-- include distribution | 签名发行的服务端模块 -->

<!-- include runtime | 本地目录与快捷键 -->

## 视图授权与嵌入页面

发行组合通过 `defaults.viewGrants` 给编译视图分配权限，例如 `{"shell":["commands.send"],"reader":["commands.receive","protection.viewer"]}`。自定义发行包需要签名。清单自述、同名安装、预览和替换视图都不能取得原实例的授权。
活动视图默认可以接收快捷键提示和活动信号、打开资源链接并申请浏览器剪贴板写入。共享状态、任意跨帧命令和可信活动上报仍需发行版授权。
`protection.filter` 和 `protection.viewer` 各自最多指定一个所有者，分别负责受保护视图和接收只读 Blob。两项权限均不授予 AI 解密能力，也不加载服务端代码。发行包服务模块的 `activate` 可返回 `endpoint`、正整数请求字节上限 `requestLimit` 和 `handle(files, body, upload, call)`。只有该模块当前启用的视图可通过 `requestProvider` 调用私有端点。

优先在需要无限画布和任务看板时使用 CX。例如，把资料放在画布上分组、连线，配合看板跟踪任务。单篇阅读直接用 Markdown，无需包装成 CX。

CX 负责画布与任务。MDX 可直接相对导入项目组件，例如 `import Panel from "../src/Panel.jsx"`。保持业务工具可独立运行，清理卸载后的监听和连接。受信任项目可用 Web Preview 与 Proxy 挂载已启动的服务，避免仅为取数嵌入整套应用。

编译视图可选择嵌入 HTTP(S) 页面。嵌入页保留自己的来源，不获得 Studio 会话，目标服务器的嵌入策略仍然生效。文档可以发起网络请求，只打开可信文档。

### 独立构建发行版

所有厂商共用 `studio distribution build distribution.json --sign-key /path/to/private.pem`。默认组合构建后使用 `dist/distribution.json`，其中包含预编译视图（studio.compiled、studio.chunks）和已整理的服务目录（serverRoot）。自定义组合直接指定各扩展源目录。服务端代码具有进程权限，只签署已审查的内容。

在目标平台按每个扩展的锁文件执行 npm ci。构建器将已安装的生产依赖、可用的可选依赖及嵌套版本复制到各自服务私有的 node_modules。构建工具放 devDependencies，运行时编译器放 dependencies，额外服务文件用 studio.serverFiles 列出相对路径。缺失必需包或使用链接依赖时构建失败。文档引用的 three 从文档工程解析。Core 不携带 MDX 编译器和 Three.js。

### 从扩展源码构建产品

每个扩展独立维护 package.json 和 package-lock.json。将 studio.type 设为 plugin，在 studio.id 中填写插件标识，例如 vendor。所有发行方共用源码编译器。可选的 studio.registration 从视图入口默认导出生成插槽，支持分块、已知界面文案翻译和构建时展开 capabilities.mjs。仅构建受信任的源码。本地缺少 TypeScript 或 esbuild 时，Studio 使用内置或已准备的工具链。若需独立生成工具类样式，设置 studio.styles 为 src 等相对目录，并安装 tailwindcss 和 @tailwindcss/cli 4。

发行方的服务模块使用 @studio/sdk/server。签名产品通过已验证的运行时 CLI 启动。-w 接受文件或目录，--uri 接受 studio:// 地址。单文件以父目录为基准。用 -p PORT 指定运行实例，查询 extension list、info、resolve 和 skill，或对发行成员执行 enable、disable、uninstall。签名成员卸载记录在发行方配置中，保留原签名文件，可再次启用。发行运行时使用 --safe-mode 和 --public-key 检查验证器，追加 restore 在本地终端恢复。

裸命令 `stu` 显示帮助。`stu .` 在浏览器打开当前目录，不修改桌面记录。`stu client start` 启动所选客户端。Launcher 首次要求选择工作目录，在设置中选择上次目录、固定目录或每次询问。目录失效时重新选择。移除记录保留文件。

客户端记录和终端会话隔离。仅复用同一客户端的兼容服务。切换使用一次性凭证，不传递隐私授权。

macOS 启动器会沿用安装时选择的窗口或浏览器模式打开文件、目录和已确认的链接。`studio launcher start --window -w PATH` 接受文件或目录。外部 `studio://` 链接需确认并只读打开，忽略项目环境。维护者完成构建后可在已登录的 macOS 图形会话中运行 `npm run test:mac`，需要 Chrome、Xcode 命令行工具及辅助功能权限。验收通过 LaunchServices 定向打开临时应用，不改系统默认关联。

开发模式和 npm 安装版使用编译后的扩展产物。日常用 `npm test` 快速检查源码，无需构建。也可只跑相关文件，例如 `node --test tests/integration/skills.test.mjs`。`npm run verify` 执行类型检查、构建、集成测试和浏览器测试，不含独立启动测试。完成构建后可用 `npm run test:startup` 单独验证开发模式冷启动与缓存命中、npm 安装版和签名发行版。测试使用隔离目录。

<!-- commands -->

<!-- include security | 工程隐私 -->

## 插件契约

在 package.json 的 `studio.contracts` 中声明版本化契约。默认命名空间为插件 ID，契约包也可用 `studio.contractNamespace` 明确指定。发布方可以是只包含声明的独立插件。运行 `studio docs contracts --json` 查看定义。提供方在 provides 中声明 implements，版本、类型、读写效果、权限和输入输出结构必须与定义一致。调用方在 consumes 中声明契约对象，并单独申请权限。字符串依赖表示直接调用指定服务。

```json
{
  "contracts": [{
    "id": "wordkit.clean", "version": 1, "selection": "single",
    "kind": "service", "effect": "pure", "permissions": [],
    "input": {"type":"string"}, "output": {"type":"string"}
  }]
}
```

```json
{
  "provides": [{
    "id": "clean", "command": "clean", "implements": "wordkit.clean", "version": 1,
    "kind": "service", "effect": "pure", "permissions": [],
    "input": {"type":"string"}, "output": {"type":"string"}
  }]
}
```

调用方声明 `"consumes":[{"contract":"wordkit.clean","version":1}]`。视图使用 `useExtensionServices().callContract("wordkit.clean", 1, text)`，宿主使用 `ctx.services.call({contract:"wordkit.clean",version:1}, text)`。挂载的界面动作通过 `useExtensionActions().run({contract:"privacy.open-redaction",version:1}, {path})` 调用，此示例还需要 read 和 privacy.dialogs.run 权限。

- single 需要唯一实现或明确绑定。用户可打开设置中的「插件契约」，按版本选择或重置提供方。发行包通过 defaults.contracts 绑定契约或分组。发布方可以用 defaultProvider 指向自身。已选提供方不可用时停止调用。
- multiple 按提供方 ID 升序返回含 provider 和 value 的结果列表。pipeline 按相同顺序串行处理，前一项输出交给后一项，输入输出结构必须一致。两种模式仅允许无需权限的纯服务，出错即中止。
- group 将同一版本的多个操作绑定到同一提供方，候选实现必须完整。界面动作仅支持 single。工程契约指定 kind 为 resource 并提供对象 schema。工程在 project.types 的 resourceCapabilities 中以契约 ID 为键声明 version 和 options。只有通过校验的选项才会出现在 item.resourceCapabilities 中。
- 隐私插件发布 privacy.resource 和 privacy.encryption 分组。切换实现不会转移密钥和授权。原有 SDK 密文需要切回原提供方读取。受保护的文件过滤器和私有端点可由可信发行包或用户授权的 host 插件注册。

在 Studio 仓库运行 `node packages/cli/index.mjs distribution verify examples/contracts/distribution.json --json` 验证独立示例。

<!-- include runtime | 插件与资源 -->

<!-- include plugin-development | 原生客户端插件 -->

<!-- include runtime | 外观提供商 -->

## 预览项目组件

用 `stu .` 打开目录，在同目录运行 `stu proxy list`。用 `npm run dev` 单独启动服务。预览优先使用项目依赖，不自动安装。

用 `stu preview open index.html` 打开可执行预览。不可信 HTML 用静态查看器。MDX 可相对引用组件，HTML 使用模块脚本。项目声明 React 时需安装匹配的 React 和 React DOM（18 以上）。独立笔记可用文档自带运行时。复杂构建请接入项目开发服务器。

```json
{"studio":{"config":{"web-preview":{"service":"demo"},"proxy":{"routes":{"demo":{"target":"http://127.0.0.1:5173","mounts":["/api/"]}}}}}}
```

只授权可信工程。同源页面共享挂载服务的访问权限。用 `stu proxy add demo http://127.0.0.1:5173` 添加临时路由，用 `stu proxy remove demo` 移除。上游服务继续运行。

### 插件开发与验收

npm 服务端插件通过授权后在独立进程运行。进程内模块可来自可信发行版或用户授权的 host 包。使用 `@studio/sdk/server` 的 `RouteContext`。在 `host.bind(ctx)` 内调用 `ctx.origin(id)`，用 `mount(path, handler)` 登记精确路径或以斜杠结尾的目录前缀。最长前缀优先。handler 接收请求、响应和可选的 Upgrade 数据。卸载时用 `dispose()` 释放来源，在 `host.close()` 清理定时器。CLI 通过 `server.namespace`、`server.cli` 和 `host.manage(action, args)` 注册。

声明消费 `web.transform` v1 后使用 `ctx.contract('web.transform')`。纯转换管线保持 `path` 和 `source`，按需返回 `code` 与 `css`。只处理已匹配扩展名，其他输入原样传递。可通过 `stu contract providers service.resolve` 和 `stu contract providers web.preview` 检查已启用实现。原始 HTTP 流仅在可信服务端通过 `service.forward` 传递。

项目配置使用 `studio.config`。代理目标限本机非特权端口。可用 `paths` 为独立代理加子路径转发，目录前缀会被剥离。动态端点用 `descriptor` 指向项目内不含密钥的 `*.endpoint.json`，包含 port、instance 和可选 websocket 端口。每次转发前通过 `probe` 核对实例。用 `socket` 指定转发到该 WebSocket 端口的路径。预览只挂载 `mounts` 中的路径，省略时包含全部路径。请只授权可信项目。

可信传输接口使用 ctx.provide(name, binding, version)。web.publish 和 web.enabled 跟随 web.preview，service.forward 跟随 service.resolve。选中实现缺失时不会回退。JS、MJS、TS 入口可导出 mount(root)。自定义格式可用 web.transform 导出同名函数，通过 stu preview open 打开。

<!-- include plugin-development | SDK 入口和 npm 服务端插件 -->

<!-- include plugin-development | 用户选择的进程内插件 -->

<!-- include plugin-development | 授权与身份验证 -->

## ResourceView · CX / MX

CX 只需要 index.json，按需添加 File 节点。MX 自动选择可读版本，交给当前文件查看器打开。语言下拉框位于正文顶部工具栏，选择跟随界面语言可清除本地偏好。相对链接和保存均使用实际的 Markdown 或 MDX 源路径。两个插件可独立停用。

第三方目录插件注册 project.types 和 resource.views，仅在支持嵌入时声明 viewerCapabilities.embed。将文件服务列出的真实子项和父项分别传入 ResourceView 的 item 和 container。提供 presentation（resource、title、instanceId、mode 和包含 label、value、options 的 selector）及 onSelectOption。声明 inlineToolbar 的查看器负责显示选择框，处理未保存修改后调用 returnViewResult。其余查看器由容器提供选择框。保留只读、受保护和禁用状态。完整示例见 tests/fixtures/variant-view。

设置 `search.projects` 为 true 时，搜索可进入自行声明搜索规则的直属子工程，普通文件夹不参与。隐私契约 `privacy.resource` 的 options 中，父工程声明 `includeOptedInChildren`，子工程声明 `allowInParent`，两者均为 true 才通过此方式委托一层。子工程的文件只遵循自身规则。

在 ResourceLink 上下文中，自定义预览插槽可以显式传入 `forwardResourceLinks` 和实际子项 `item`。子视图在用户操作时调用 `useResourceLink()` 返回的函数。宿主根据自己的子项确定源路径，验证窗口来源和权限，拒绝被拦截、受保护或经过过滤的源。资源查看器自动转发链接。文件和目录查看器均可声明 `viewerCapabilities.embed` 为 false 来拒绝嵌入。仅替换 Markdown 预览时，向 `file.preview` 注册对应文件后缀即可。

源码编辑器注册为角色 `editor` 的资源查看器并声明 `viewerCapabilities.edit`。优先采用满足条件的用户首选编辑器。保存后可调用 `returnViewResult('return-to-preview')` 返回预览。声明 `viewerCapabilities.text` 可参与基于过滤后内容的文本比较，该声明不授予文件访问权限。

<!-- include runtime | 工作进程中的资源服务 -->
