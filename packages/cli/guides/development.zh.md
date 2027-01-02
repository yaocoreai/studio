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

## 框架设计与架构决策

文件和目录都是资源，工程插件赋予资源特定含义。优先使用脱离 Studio 也能读写的 Markdown、HTML、JSON 等通用格式。缺少可选查看器时，在权限允许的范围内保留普通浏览能力。不得绕过必需的过滤器或授权检查。

按以下顺序判断功能放在哪里，前一项能满足需求就不继续增加抽象。

1. 复用操作系统、浏览器、npm 或项目已有依赖。复杂应用保持独立运行，按需通过组件、服务或代理接入。
2. 优先扩展负责数据和写入规则的插件。例如工作台负责排列组件，CX 提供待办列表并移动看板卡片。其他插件可自行贡献组件。
3. 功能需要独立启停时再拆成插件。验证禁用后相关入口消失，其他资源仍能正常使用。
4. 跨插件访问先复用公开契约。只有独立的提供方和消费方存在具体协作需求时才新增契约，并说明数据归属、权限、错误和提供方退出时的行为。
5. 只有公开扩展点缺少通用机制时才修改核心。说明缺少什么能力、为什么插件无法解决，避免在核心写入格式名称、插件 ID 和业务规则。

官方插件是默认实现。禁用默认提供方后，用同等授权的独立插件通过公开 SDK 验证相同操作。若无法替换，先排查架构缺口。同时验证权限拒绝和卸载清理。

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

## 跨视图弹出层

替代布局挂载一个 `OverlayHost`、对应的 `PromptHost`、轻提示宿主和声明的弹层插槽。默认布局下，声明消费 `layout.open-settings` 后，可传入 `{fileRule: 'hiddenFiles'}` 打开并聚焦文件规则。未知字段会被拒绝。此操作不会修改设置。

包括内置插件在内，调用 `GlobalPrompt` 都要在 `studio.consumes` 中声明提供方的操作（默认 `layout.show-prompt`）。宿主核实调用者身份，命令授权不能替代声明。外部 HTTP(S) 链接由提供方在用户确认后打开。

普通插件视图由框架连接。使用本地 `Modal`、`Sheet`、`ConfirmDialog` 和菜单处理视图内交互。工作台级确认使用 `GlobalPrompt`，复杂表单通过 `useOverlayLauncher` 和 `useOverlayForm` 调用同插件的 `layout.overlay` 视图，嵌套表单分别注册操作。每个表单一次接受一个请求，重复请求返回 `VIEW_BUSY`。关闭子层时保留父层草稿。

锚定弹层的触发器和面板分属同一插件的两个视图。将面板声明为 `layout.overlay` 贡献，设置 `surface: "overlay"` 和 `render: true`。两个视图使用相同的插件限定名称。无需命令收发授权。框架逐层换算坐标，支持滚动、边框和正向轴对齐缩放。锚点移除或离开可见视口时收起面板。

```tsx
import { useWorkbenchPopover } from '@studio/sdk/react'
import { Button, WorkbenchPopover } from '@studio/ui'

function Trigger() {
  const open = useWorkbenchPopover('example.details')
  return <Button onClick={e => open(e.currentTarget)}>Details</Button>
}

function Panel() {
  return <WorkbenchPopover command="example.details" label="Details">
    {close => <Button onClick={close}>Close</Button>}
  </WorkbenchPopover>
}
```

宿主需要明确授权独立应用。宿主从 `@studio/sdk/react` 导入 `StudioEmbed`，指定精确的 HTTP(S) 来源和最小能力列表。普通 DOM 宿主调用 `bindStudioEmbed(frame, origin, capabilities)`，卸载时执行返回的清理函数。每个独立应用边界都需授权，只有各层共同允许的能力可以通过。不要对任意网页、来源不透明的沙箱或验证页面开启。

```tsx
<StudioEmbed title="Palette" src="https://app.example/palette"
  origin="https://app.example" capabilities={['notice', 'choose']} />
```

### 自动嵌入运行时

Web Preview 在编译后的应用入口执行前加载公开运行时。其他自有应用可以通过 `@studio/sdk/server` 的 `embedRuntimeScript()` 获取脚本，在已有 CSP 允许的入口中先于应用代码加载。浏览器打包入口也可以调用一次 `@studio/sdk/dom` 的 `installEmbedRuntime()`。不修改用户文件，不向无关网站注入脚本，不放宽 CSP。`StudioEmbed` 默认与接入页面自动协商，纯展示内容使用 `runtime="off"`。

中间页面只需声明允许接入的子页面，无需编写消息监听器。

```html
<iframe src="https://picker.example/app" data-studio-origin="https://picker.example"
  data-studio-capabilities="choose notice" data-studio-environment></iframe>
```

每个参与的页面都应加载运行时。通过 `window.studioEmbed?.state` 读取状态，React 使用 `useEmbedRuntime()` 订阅，DOM 应用可以读取 `getEmbedRuntime()?.state`。等到 `available` 为真后再调用 `window.studioEmbed.ui`。可用能力取各层授权的交集。宿主开启 `environment` 并逐层允许后，应用可读取主题和语言并自行决定是否应用。

独立 React 应用挂载一个 `OverlayHost` 承载本地结构化交互。`useNotice`、`ActionTooltip`、全部可选的简单 `MoreMenu` 和使用标准 Confirm 操作的普通非破坏性纯文本 `ConfirmDialog` 可以自动委托。复杂表单、自定义操作和嵌套菜单留在当前页面。需要独立工作台区域时使用已声明的视图。展示结果不能代替可信授权。需要显式连接时仍可使用下面的底层接口。

```ts
import { connectStudio } from '@studio/sdk/dom'
const ui = connectStudio()
const index = await ui.choose(trigger, 'Color', ['Blue', 'Green'])
if (index !== null) await ui.notice('Selected')
```

应用可以在无法自动定位宿主时向 `connectStudio` 传入精确父来源。选择返回从零开始的索引或取消时的 `null`。`confirm(text, signal?)` 返回布尔值，`hint(element, text, signal)` 由信号关闭。只传可公开展示的文字。处理 `PERMISSION_DENIED`、`VIEW_UNAVAILABLE`、`INVALID_INPUT` 和 `VIEW_BUSY`。独立运行时可以保留本地交互，拒绝或超时不能视为确认。接口不传递文件、命令、授权、HTML 或脚本。

自有预览文档的双向通信使用 `@studio/sdk/react` 的 `usePreviewChannel`。在 iframe 加载时调用 `open(event.currentTarget)`，用 `send` 发送业务数据。DOM 宿主可使用 `@studio/sdk/dom` 的 `openPreviewChannel`，卸载时调用 `close()`。预览脚本使用 `connectPreview`。HTTP 页面必须声明精确来源。只有隔离的 data HTML 或沙箱 srcdoc 可省略来源，更换内容时重新挂载。通道不授予工作台权限。插件负责校验消息内容和业务权限。

## 轻提示

通过公开 React SDK 将简短的操作结果交给当前布局展示。例如，复制成功后调用 `studio.notice(t('Copied'), 'success')`，其中 `studio` 来自 `useStudio()`，`t` 来自 `useTranslation()`。提示类型支持 `info`、`success`、`warning`、`error`。自动保存使用 `@studio/ui` 的 `useSaveNotice()`，写入完成后调用 `saved(message, true)`。

输入错误就近显示在字段旁，重试按钮放在加载失败的内容旁。进度、冲突和权限风险使用 `InlineMessage` 或 `Alert` 持续显示，直到问题解决。轻提示中不得包含凭据、受保护内容或原始服务响应。

由布局统一挂载 `@studio/ui` 的 `NoticeHost`，传入 `useNotice()` 返回的 `current`。可选的 `position` 支持 `top-center`（默认）、`top-right`、`bottom-right`。在组件库搜索 `NoticeHost` 可体验四种提示类型。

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

## 思维导图查看器接口

文件插件提供三个查看器。工程目录使用 mindmap，XMind、FreeMind 和 OPML 使用 mindmap.exchange，Markdown 可选 mindmap.markdown。查询目录声明时传入 dir 为 true。打开前检查实际工程类型和访问权限。

在 `consumes` 中只声明实际调用的接口。`files.list-formats`、`files.list-viewers`、`files.detect-format` 和事件 `files.viewers-changed` 默认查单个文件，传 `{ "dir": true }` 查目录。后缀只提供候选。`explorer.list-projects` 需要 `explorer.projects.read`，确认 `projectType` 为 `files:mindmap`，入口是 `map.json`。单个同后缀文件和空目录都不算工程。使用 `files.get-capabilities` 查询声明，能力不授予权限。仅在用户操作时调用 `explorer.open-with`，声明 `read`。外部格式先转换为副本再编辑。不要把 `mindmap` 当作插件 ID，也不要直接写类型映射。

```json
{
  "consumes": ["files.detect-format", "files.get-capabilities", "explorer.open-with"],
  "permissions": ["read"]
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

## 界面翻译覆盖检查

使用 `@studio/sdk/react` 的 `useTranslation()` 和固定英文键。插件标题、说明、贡献项、无障碍标签和整句提示都要翻译。保留 `{count}` 等占位符，先翻译再填值。标识符和用户数据保持原样。内置插件要同步更新 `languages/<locale>/package.json` 中的英文、简体中文、德文、日文和韩文词典。第三方 `ui.languages` 可只覆盖部分词条。

`node --test tests/integration/language.test.mjs tests/integration/translation-coverage.test.mjs`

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

## 从 GitHub 安装和更新插件

使用公开仓库的 GitHub Releases。发布者用 `studio extension pack .` 打包，每个发行版上传一个编译好的 `.tgz`。标签应与包版本一致，允许添加 `v` 前缀。Studio 核对 GitHub 提供的 SHA-256 和包身份，不运行仓库的构建脚本。安装前检查仓库、版本、权限和依赖，确认后再运行带 `--yes` 的命令并完成授权。全局安装和更新时，将下列命令中的 `--local` 都改为 `--global`。

```sh
studio extension install github:yaocoreai/studio-plugin-photos --local --dry-run
studio extension install github:yaocoreai/studio-plugin-photos --local --yes
studio extension info photos --local --json
studio extension update photos --local --dry-run
studio extension update photos --local --yes
```

也可以传入仓库地址 `https://github.com/yaocoreai/studio-plugin-photos` 或发行版的 `.tgz` 直链。安装指定标签用 `github:yaocoreai/studio-plugin-photos#0.2.1`，更新指定标签用 `--to 0.2.1`。省略标签时，更新按插件 ID 从原仓库取最新正式版。安装时指定标签不会锁定后续更新。

在 `info` 中核对 `source`、`repository`、`tag` 和 `asset`。GitHub 来源为 `github`，npm 来源为 `npm`，本地压缩包和本地构建为 `local`。批量更新跳过本地来源。旧版本的安装记录不会自动识别为 GitHub 来源。切换来源前，先在同一范围卸载原插件，再从新来源安装。

## 外部链接与发行更新

macOS、Windows 和 Linux 仅按要求运行 `studio launcher install`。裸命令 `stu` 显示帮助。`stu .` 在浏览器打开当前目录，不修改桌面记录。`stu client start` 启动所选客户端。Launcher 首次要求选择工作目录，在设置中选择上次目录、固定目录或每次询问。目录失效时重新选择。移除记录保留文件。

使用独立可信公钥执行 `studio distribution install release --output my-app --public-key public.pem`。发行包需要稳定的产品 ID。更新时指定同一目录，运行 `studio distribution run my-app --public-key public.pem`。用 `studio distribution rollback my-app --public-key public.pem` 切回已验证的上一版。切换仅影响后续启动，不恢复用户数据，旧版本保留在安装目录。

扩展可在 `viewDefaults.page` 和 `viewDefaults.resource` 列出自身已公开的普通插槽。每项只接受 `slot` 和可选的布尔字段 `render`。仅未显式声明渲染位置的声明式视图使用这些默认值。

## 安装确认与后台权限

按当前发行版的扩展清单管理启用、停用和卸载。停用前会检查依赖，设置页保留当前布局。移除最后一个布局须在 CLI 明确确认无界面运行。停用保护视图不移除强制文件检查。

连接工作台时，单包安装在图形弹窗中核对来源、权限、摘要与目标环境。离线安装、更新或回退时在本机终端核对。由当前验证器确认身份。CLI 命令默认输出可读英文，预演同样适用。加 `--json` 从标准输出取得单个 JSON 结果；交互授权和后台进度由标准错误输出。指南正文和文件内容保留原有语言，MCP 始终使用 JSON-RPC。密码和验证码输入隐藏。默认使用系统身份验证，授权不依赖隐私库。`--yes` 不能代替验证。运行 `studio --safe-mode` 查询全局验证器状态。在验证器可用且发行组件完好时，可用 `studio --safe-mode restore` 重新验证并恢复已停用或已卸载的全局验证器。

需要运行本机工具时，在插件清单中声明 `runtime: "server"`、`server.entry` 和 `system.native.run`。Git、Sitenera 和第三方插件共用 Server Worker 接口。工作进程以当前系统账户权限访问文件、网络和进程。请只授权可信代码及依赖。只读会话、未关联目录的会话及 Windows 环境禁止执行。校验通过的发行版工作进程继承安装信任，项目 npm 工作进程还需针对目录及构建产物单独授权。

普通视图可通过 `replaces` 指定被替换的提供者 ID，插槽和贡献 ID 保持一致。私有后台服务用 `visibility` 的 `private` 值声明。私有服务不可暴露给 CLI、MCP 或其他扩展。

在 macOS 可执行 `studio distribution app release --output Product.app --public-key public.pem` 生成带运行时的本地签名应用。使用独立的可信公钥。产品可通过 `product.icon` 指定清单同目录下的 icns 文件。发行版验证构建产物后，在独立进程中运行工作进程。公开分发前需自行完成平台签名及公证。

## 签名发行的服务端模块

发行方用 `distribution.json` 的 `servers` 指定扩展 ID，将各自独立的 `server.mjs` 编入运行时。服务声明 `runtime: "server"`，通过公开契约检查调用来源、权限、版本和读写状态。模块可导出 execute、activate 以及 capabilities 和 verify。可选的 `verifier` 必须指向其中一个模块。安装候选包不能验证自身。服务端代码具有进程权限，须审查后签名。先用独立工具包和可信公钥验证，再用发行包自己的运行时启动。普通安装和预览不加载这些代码。完整示例见公开工具包 README 的 Product server modules。

## 本地目录与快捷键

扩展用 `externalOpen` 接收已授权的文件打开请求，多个接收者由发行配置 `defaults.fileOpener` 明确选择。扩展可托管工程目录及自有 URI，不能重绑定 file。目录树和文件编辑器可以独立替换。

Core 管理快捷键的注册、作用域、双列继承、冲突和派发。扩展声明 `contributes.keybindings`，通过 `useKeybinding` 注册处理器，通过 `editMapping` 和 `shortcutConflicts` 实现设置界面。修改共享键位需要 `keybindings.settings.write`。跨扩展启动全局命令须由接收者声明 `publicLauncher`。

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

## 命令入口

```text
studio host list | use | remove
studio client list | use | start | enable | disable | revoke
studio trust list | revoke
studio open
studio status
studio doctor
studio update
studio extension toolchain | store | list | info | skill | resolve | call | run | install | update | enable | disable | uninstall | rollback | create | dev | build | verify | pack | deploy
studio file stat | list | read | write
studio docs sdk | ui | interfaces | contracts | slots | services | actions | events | contexts | commands | keybindings | settings | service | action | event | context | types
studio install
studio i
studio rm
studio plugin search
studio uninstall
studio link
studio list
studio info
studio search
studio enable
studio disable
studio run
studio resolve
studio contract list | info | providers | bind
studio distribution dev | build | verify | run | install | rollback | app | command
studio mcp
studio launcher start | install | uninstall | status | list | add | remove | open | rename | move | startup | settings
studio proxy add | list | remove | resolve | open
studio preview open | list | resolve
```

## 工程隐私

在资源管理器中右键支持的工程，选择「隐私」，逐个文件预览和确认。CX 允许对直属 Markdown 和 MDX 文件做字段脱敏，结构文件 index.json 不参与整文件加解密。直属 MX 工程按自身声明处理。MX 的直属 Markdown 和 MDX 文件支持脱敏、加密和解密。加密后的版本在解密前不参与普通阅读。其他资源和子目录保持原样。

在 project.types 上声明可选的 `resourceCapabilities["privacy.resource"]`，设置 version 为 1，规则放在 options 中。省略时不显示工程隐私菜单。版本 1 的每条规则用 names 精确匹配文件名或用 extensions 匹配小写扩展名，二选一。exclude 忽略大小写，只排除当前规则中的文件名。多条命中规则的 operations 取并集，不声明的操作不开放。默认只处理直属文件。children 可指定允许委托的直属工程类型 owner:id，只委托一层，子工程使用自己的规则。每个列表至多 64 项。仅声明 children 时可使用空的 rules 数组。

预览与确认前，隐私插件重新核对当前生效的声明，统一执行文件检查、文本格式校验、人工复核、保险库会话检查、版本检查与写入。契约不会向格式插件回传明文或密钥。声明只定义工程操作，单独打开文件仍使用原有文件命令。声明不授予权限，也不能替代访问控制。

```json
{
  "slot": "project.types",
  "id": "book",
  "match": {
    "dir": true,
    "extensions": [
      ".book"
    ]
  },
  "resourceCapabilities": {
    "privacy.resource": {
      "version": 1,
      "options": {
        "rules": [
          {
            "names": [
              "index.mdx"
            ],
            "operations": [
              "redact"
            ]
          },
          {
            "extensions": [
              ".md",
              ".mdx"
            ],
            "exclude": [
              "index.mdx"
            ],
            "operations": [
              "redact",
              "encrypt",
              "decrypt"
            ]
          }
        ],
        "children": [
          "multilingual:mx"
        ]
      }
    }
  }
}
```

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

## 插件与资源

用 `stu . --filesystem local-fs` 明确选择发行版内已启用的本地提供者。无效选择会拒绝启动。进程内文件系统可由用户授权的 host 插件提供，服务也可以由授权的 npm 插件提供。项目插件用 mount 或视图扩展。工程类型可用 `search: {files: ['.md'], directories: ['.mx']}` 限定索引范围。通过 `resource-contract` 声明的 `resource.open` 和 `resource.reveal` 版本 1 实现打开和定位。多个实现时用 `stu contract bind resource.open ID` 选择。宿主命令在 server.namespace 和 server.cli 中声明。桌面控制使用 `stu launcher status`。

`stu` 与 `studio` 共用入口。项目在 package.json 的 `studio.plugins` 数组列出启用的包名或相对源码目录。用 `stu i @scope/name@1` 安装到 devDependencies 和 node_modules，提交 package-lock.json，复现用 npm ci。用 `stu link ./tools/outline` 引用源码。GitHub 示例为 `stu i owner/repo#tag --r=github`。用 `--registry URL` 指定 npm 镜像，`-g` 选择个人范围。用 `stu plugin search TERM` 查找包，`stu rm ID` 移除。只加载明确列出的插件。安装禁用生命周期脚本，执行本机插件前核对来源和目录信任。

`studio.capabilities` 的 methods、states、events、contributions 分别声明方法、上下文、事件和插槽。视图方法指定 runtime 为 view。用 useCapabilities(owner) 访问服务、动作、插件设置、事件和贡献。共享上下文用 useExtensionContext 读取。保留 consumes 声明和契约版本，提供者可选。顶部按钮用 layout.actions 和 ToolbarAction 的 badge，弹层用 layout.overlay。

启动后用 `stu search TERM --scope docs --content --json` 搜索。local-fs 提供本地文件访问。工程类型和挂载声明 search，可选 deny 禁止、self 仅入口、traverse 由宿主遍历、delegate 由插件筛选。挂载默认 self。挂载 search(path, options) 返回最多 100 个相对路径，工程 search 返回当前层名称。用 useResources().open(uri, intent) 选择 open、browse、preview、edit、compare、reveal。声明消费 resource.open@1 和 resource.reveal@1，查看器通过 intents 声明支持的用途。

## 原生客户端插件

在用户范围执行 `stu link -g ./my-client`。在 package.json 的 studio 下声明 type 为 plugin、apiVersion 为 1、id 为 my-client 和 `client: {"entry":"index.mjs","commands":["start"]}`。项目包不能注册原生客户端。原生代码拥有当前用户权限，首次执行或包内容变化需审核。用 `stu client use my-client` 选择，`stu client start` 启动，`stu client revoke my-client` 撤销后续授权。禁用官方启动器可运行 `stu client disable launcher`。

入口通过 `await import(process.env.STUDIO_CLIENT_SDK)` 加载 SDK，调用 `startSession({id:process.env.STUDIO_CLIENT_ID},{root:process.cwd()})`，退出时调用返回对象的 close()。用 clientView(编译产物目录) 注册视图，首参数传入 view 和 request(context,message)。视图声明 manage 权限和 clientRequest 服务，通过 `studio.api('clientRequest',{action,navigate:true})` 请求切换。仅所属视图可调用。返回目标端口 destination 和一次性 ticket，不保存票据。通过 layout.client、layout.overlay、settings.content 提供界面。配置按客户端在用户目录隔离。签名发行版在构建时选定随包集成。

### 客户端生命周期和发行版

每次用 `await sdk.launchUrl(session, 'browser')` 生成一次性地址，WebKit 用 `'window'`。直接访问 session.url 不带客户端控制权。通过 `await sdk.clientSessions(id)` 发现同一客户端的会话，复用前核对目录、读写权限、产品和环境。调用 startSession 时可指定 profile 隔离界面状态，退出时关闭自己创建的会话。

视图调用 `studio.api('clientRequest', {action:'next', navigate:true})`。在 request(context, message) 中校验业务动作并返回 `sdk.navigateTo(targetSession, context)`。有未保存更改时框架阻止切换。只有当前客户端注册的视图能使用该服务。订阅变化时使用 `studio.api('clientRequest', {watch:true, version})`，客户端实现 `watch(version, response)`，连接关闭时释放监听。action 名称由插件自定。独立示例见 tests/e2e/client-sdk.test.mjs。

npm 版启动器安装的 macOS 图标执行 `stu client start`，第三方入口应处理 --browser、--window、-w PATH 和已确认的 studio:// 地址。外部链接通过 SDK 的 resource 参数以全局只读方式打开。已有图标可用 `stu launcher install` 重新生成。禁用默认客户端后需要明确选择替代项。

签名发行版通过 presets/desktop.json 的 clients 和 defaultClient 选定 clients/ID 下的受信包。studio.client.integration 指定集成模块，提供 createClient(product)、可选的 lastFolder()、productLauncher(stage, product, prepare, icon)、inspectInstallation() 和 writeLauncher(stage, mode, cliDirectory)。installation 声明平台 platform、Applications 下的包名 bundle 和输出后缀 suffix。这些钩子由发行者选定。用户安装的客户端独立运行，不能通过客户端配置替换签名发行版或更新目标。

### 签名原生窗口

在安装了 Xcode 工具的 macOS 上构建 Studio 后运行 `npm run test:mac:orbit`。tests/macos/orbit 提供独立的 Swift、AppKit 和 WKWebView 示例，使用自己的客户端包、编译视图和私有管道。测试把应用安装到临时 Applications 目录，先从 CLI 启动，再移除构建工具和发行源目录，直接启动已安装应用。使用临时 Ed25519 发行密钥和 macOS 本机临时签名，不包含 Developer ID 签名和公证。

打包工具和签名运行时的 defaultClient 必须一致。打包钩子需要在签名前调用 prepare(resources)，资源目录必须在暂存目录内。通过 `distribution run RELEASE --desktop --public-key KEY` 启动内置运行时。单独的 IPC 连接不会选中客户端。受信集成模块接收 `createClient(product, sdk)`，可在返回对象中提供异步方法 `openSession(session)`，将 `await sdk.launchUrl(session, 'window')` 通过私有通道交给原生窗口。不要记录票据。未实现该方法时默认打开浏览器。WebKit 的网络例外仅限 localhost 及其子域，以便加载独立来源的插件视图。显式指定 Swift 的最低部署版本。

## 外观提供商

项目使用 `stu i @scope/name`，个人安装使用 `stu i -g @scope/name`。变更源码包后重启。纯数据插件只需一个 package.json，顶层声明版本，在 studio 中声明独立 id、type 为 plugin、apiVersion 为 1，并通过 contributes.slots 提供资源。

- `ui.languages` 支持同语言的部分词条覆盖，含 en 和 zh-CN。用户指定顺序优先，其次是项目、个人和预装提供商，同级按提供商 ID 稳定排序。缺失时回退英文。授权提示使用发行版可信词典。
- `ui.themes` 的 light、dark 接受 `210 70% 40%` 格式的 HSL 分量。metrics 可声明 radius、controlHeight、spacing、fontSize、lineHeight、borderWidth、shadow 和 motionDuration。禁止注入 CSS 或脚本。
- `ui.icons` 通过 paths 将 folder-open 等语义键映射到 24 单位的 SVG 路径。选中的包逐项优先。`ui.fonts` 声明 sans 或 mono 角色和 resources 中的 WOFF2 字体。
- 可信设置宿主可复用 `@studio/ui` 的 `AppearanceSettings`，也可贡献 `settings.appearance`。布局、主题和字体使用 `owner:id`。设置写权限只授予已审查的视图。敏感提示用 `@studio/sdk/react` 的 `TrustedText` 包裹。

已安装的应用交给操作系统管理。项目服务通过 npm scripts 或项目 CLI 启动。

在 Studio 源码目录运行 `npm run build -- --ui-provider ./vendor-ui`，显式选择已审查的产品组件实现。vendor-ui/index.tsx 按名称导出符合 @studio/ui 类型的 React 组件。构建会拒绝未知或不兼容的导出。签名前用新 SDK 编译视图。预编译视图保留原有组件实现。工作目录设置不能选择可执行的组件库。

其他布局可用 `SettingsPanel` 并指定 category="appearance" 复用设置面板。主题可用 recipes 设置 button、input、select-trigger、dialog-content、tabs-trigger、dropdown-menu-item 的 radius、spacing、lineHeight、fontSize 和 motionDuration。例如 `{"slot":"ui.themes","id":"compact","recipes":{"button":{"radius":6}}}`。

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

## SDK 入口和 npm 服务端插件

文件接口、request、call、subscribe 和 whileVisible 从 `@studio/sdk` 或 `@studio/sdk/core` 导入。普通 DOM 视图将 studio.adapter 设为 dom，在 contributes.slots 显式声明 render，默认导出含 slot、id、mount(element, context) 的数组。context 提供 props、state、sdk 和取消信号 signal。可返回 update(props, state)、suspend()、resume() 和 dispose()。类型见 `@studio/sdk/dom`。React 组件和 Hook 使用 `@studio/sdk/react`，项目无需跟随 Studio 界面选择框架。

用 `stu install PACKAGE` 安装已审查的包，也可以用 `npm install -D --ignore-scripts PACKAGE`，再把包名写入 package.json 的 studio.plugins。使用独立插件 ID 和 node_modules 中的包名。studio.runtime 设为 server，权限声明 system.native.run，读取文件另加 read。server.entry 指向包根目录的 .mjs 文件。声明 server.exports，可选 server.namespace、server.cli 和与 /ID 一致的私有 server.endpoint。直接声明视图插槽。参考 `@studio/sdk/server` 的 ActivateWorker 类型导出具名 activate 函数，返回 host 管理路由与命令、invoke 处理公开服务、handle 处理私有请求。跨进程服务调用要等待返回值。

在本地终端运行 `stu .`，确认目录信任，再逐包选择长期授权、仅本次或取消。授权绑定项目目录、包名、插件 ID、版本、编译产物、权限和安装范围。未批准的包保持停用。独立进程可管理生命周期，仍具备当前用户的系统权限，不能当作安全沙箱。用 `stu trust revoke .` 撤销后重启。用 stu host 选择进程内基础服务。

在独立测试环境用 `stu extension disable proxy` 和 `stu extension disable web-preview` 停用原实现。源码 examples/npm/harbor 和 examples/npm/lantern 使用独立 ID，接管相同命令。按插件 ID 配置 studio.config.harbor.routes 和 studio.config.lantern.service。构建后用 `node --test tests/e2e/npm-servers.test.mjs` 在临时项目验收两个 npm 包。

运行 `stu extension create sample --dom` 生成只含中立 SDK 与服务端类型声明的 TypeScript 插件。项目无需安装 React，就可以用 `stu extension build sample` 构建。React 模板使用 `--ui`。用 `stu docs sdk mountView --json` 查询导入入口。

私有端点可声明按字节计的 server.requestLimit，以及配套的 server.uploadHeader 和 server.uploadLimit。handle(files, body, upload, call) 中的 call 仅在当前请求期间有效，沿用已认证视图的服务权限。invoke 可读取宿主提供的调用方信息，reconcile 接收启用插件的 ID 和代次。同步文件过滤器、主文件系统和授权验证器可由用户授权的 host 插件提供。独立进程可使用只读文件接口、契约与路由服务，仍具备当前用户的系统权限。

## 用户选择的进程内插件

普通 npm 包在 studio.runtime 声明 host，申请 system.native.run 和 system.host.run，用 studio.server.entry 指向包根目录的 ESM 文件。代码具有当前用户的完整进程权限，影响全部项目。先审查包及依赖。目录信任不能启用它，常规服务使用 server 独立进程。

请用隔离账号体验源码 examples/npm 下的 grove、veil、keygate。分别执行 npm pack，在 `npm install --prefix "$HOME/.studio" --ignore-scripts` 后附上三个压缩包路径，一起安装。用本地终端执行 `node "$HOME/.studio/node_modules/studio-demo-keygate/enroll.mjs"` 设置独立测试口令。Veil 仅遮盖示例字段并拒绝受保护的写入，不迁移密钥、映射或保险库数据，勿用于真实敏感笔记。

```text
stu host use studio-demo-grove studio-demo-veil studio-demo-keygate
stu host list
stu host remove grove veil keygate
```

由切换前的验证器一次批准整批变更。可选的 prepareHost() 在授权后、提交配置前运行。变更后重启会话。npm 升级或卸载不会改变已选定的构建快照，升级需要重新 use，卸载前按插件 ID 执行 remove。安全备份 ~/.studio-trust，快照损坏时从可信备份恢复。

- server.replaces 指定被替换的 ID。server.after 列出必须先启动的 ID。server.needs 按 contract 和整数 version 要求唯一提供者。缺失、冲突或循环依赖会阻止启动。
- server.filesystem 设为 file，由 activate 返回 storage(context)。可用 context.local(driver) 接入兼容 Node 的驱动，保留范围读取、预览、版本、搜索和流式传输等完整接口。可用 filesystem(port) 适配六个公开操作。异步 middleware 的 before 按 order 升序执行，after 逆序执行。中间件覆盖服务接口，内部直接调用存储接口。
- server.filters 启用后必须同步提供 file.guard、file.afterRead、file.beforeWrite、file.beforeImport、file.beforeExport。引用格式可增加 file.reference。抛错即可阻止操作。自建存储须主动执行过滤器。
- server.verifier 启用时导出 capabilities 和 verify。验证用户后原样返回 challenge 和 digest。禁止明文保存口令或让候选验证器批准自己。

## 授权与身份验证

打开普通目录无需设置密码。敏感操作默认使用系统验证。在「设置 → 工作台 → 授权」中选择验证方式或重新设置密码，对所有项目生效。切换前先验证当前方式，切回系统验证时还需通过系统验证。不要在网页、终端提示或聊天中输入系统登录密码。

- macOS 使用 LocalAuthentication，由系统选择 Touch ID、Apple Watch 或登录密码。
- Windows 11 通过桌面窗口接口调用 Windows Hello，需要 Windows PowerShell 和已配置的 Hello 验证方式，可使用设备 PIN。
- Linux 由管理员审查后按需将发行包中的 dist/providers/authorization/ai.yaocore.studio.policy 安装至 /usr/share/polkit-1/actions/。需要活动会话、Polkit 认证代理、pkaction 和 pkcheck。策略使用 auth_self，不缓存授权，不授予 root 权限。Studio 不会自行安装系统策略。

首次配置时若系统验证不可用，可在本地设置并确认至少 12 个字符的独立授权密码。Studio 在 ~/.studio/authorization 下保存加盐的 scrypt 验证记录。已选择的方式不可用、取消或验证失败时停止操作。请先恢复所选验证器的访问能力再重试。不要向代理提供凭据。隐私保险库、密钥与恢复码独立管理。更换验证方式不会自动撤销已有信任。

### 验证器契约

通过已批准的 host 包声明 server.verifier 或通过可信发行版指定 verifier。全局同时选择一个验证器，更换由当前验证器批准。服务端入口导出两个函数。

- capabilities(options) 返回 method、available、interaction 和 methods。每项方法包含 id、title 和 available。无可配置方法时返回空数组。设置页面仅接收公开信息。可选的 revision 用于绑定本次验证和配置版本。
- verify(request) 接收 action、scope、root、permissions、details、capability、challenge、digest、prompt、signal 和 valid。修改设置时会传入目标 method。保存前验证当前方式，写入前调用 valid，响应取消信号，失败时抛错。只有验证成功后才能返回原始 challenge 和 digest。
- interaction 为 prompt 时使用隐藏输入接口，设置密码时可以传入 repeat 标签。system 或 external 模式下，工作台先确认操作计划，再由插件自行验证身份，无需网页密码框。CLI、启动器和浏览器共用验证器。禁止在项目清单、日志、授权记录和命令参数中保存凭据。

## ResourceView · CX / MX

CX 只需要 index.json，按需添加 File 节点。MX 自动选择可读版本，交给当前文件查看器打开。语言下拉框位于正文顶部工具栏，选择跟随界面语言可清除本地偏好。相对链接和保存均使用实际的 Markdown 或 MDX 源路径。两个插件可独立停用。

第三方目录插件注册 project.types 和 resource.views，仅在支持嵌入时声明 viewerCapabilities.embed。将文件服务列出的真实子项和父项分别传入 ResourceView 的 item 和 container。提供 presentation（resource、title、instanceId、mode 和包含 label、value、options 的 selector）及 onSelectOption。声明 inlineToolbar 的查看器负责显示选择框，处理未保存修改后调用 returnViewResult。其余查看器由容器提供选择框。保留只读、受保护和禁用状态。完整示例见 tests/fixtures/variant-view。

设置 `search.projects` 为 true 时，搜索可进入自行声明搜索规则的直属子工程，普通文件夹不参与。隐私契约 `privacy.resource` 的 options 中，父工程声明 `includeOptedInChildren`，子工程声明 `allowInParent`，两者均为 true 才通过此方式委托一层。子工程的文件只遵循自身规则。

在 ResourceLink 上下文中，自定义预览插槽可以显式传入 `forwardResourceLinks` 和实际子项 `item`。子视图在用户操作时调用 `useResourceLink()` 返回的函数。宿主根据自己的子项确定源路径，验证窗口来源和权限，拒绝被拦截、受保护或经过过滤的源。资源查看器自动转发链接。文件和目录查看器均可声明 `viewerCapabilities.embed` 为 false 来拒绝嵌入。仅替换 Markdown 预览时，向 `file.preview` 注册对应文件后缀即可。

源码编辑器注册为角色 `editor` 的资源查看器并声明 `viewerCapabilities.edit`。优先采用满足条件的用户首选编辑器。保存后可调用 `returnViewResult('return-to-preview')` 返回预览。声明 `viewerCapabilities.text` 可参与基于过滤后内容的文本比较，该声明不授予文件访问权限。

## 工作进程中的资源服务

同一个包可声明视图、插槽和 `server.entry`。用 `@studio/sdk/server` 的 `ActivateWorker` 类型导出 `activate`。服务行省略 runtime 时，由返回对象的 `execute(request, ctx)` 处理。声明输入输出结构和 read、write 或 pure 效果。仅限自身调用的服务设为 private。服务行显式声明 `runtime: "server"` 时使用 `invoke`。发行版不得将工作进程列入进程内的 `servers` 清单。

宿主按请求提供 `WorkerRequestContext`。声明 resource 服务和读取权限后，可使用 `ctx.resources.read`、`list`、`previewText`、`previewFile`。写操作还需写入权限才可调用 `checkWrites`、`savedBytes` 和 `verifySaved`。用快照修订号检测并发编辑，长时间读取时传入 `signal` 和 `onProgress`。用 `ctx.project` 访问归属本插件的工程资源，通过 `ctx.services.call` 调用声明的依赖。提供方缺失、版本冲突或权限被拒时应停止操作，禁止绕过文件服务直接访问磁盘。

项目挂载使用 Server Worker 进程。将 `mount.entry` 声明为相对路径的 .mjs 文件，申请 `read` 和 `system.native.run` 权限，可写资源另需 `write`。使用 `@studio/sdk/server` 的 `WorkerMount` 类型导出 `mount`。目录信任和编译产物授权分别检查，产物变化后需要重新授权。关闭挂载时终止进程。只读和未关联目录的会话不会启动挂载进程。

在 `consumes` 中声明 `service.lease` 第 1 版。具备 read、write 和 `system.native.run` 权限的写操作可以调用 `ctx.services.call({ contract: 'service.lease', version: 1 }, { session, active, routes })`。选定的代理提供方管理租约。session 使用随机 UUID，active 是活动名称数组，routes 是由 `{ name, path, port, publicHost }` 组成的数组。结果为 `{ name, url }` 数组。用 `{ session, active }` 续期，用 `{ session, active: [], release: true }` 释放。宿主提供调用者身份。提供方消失时应丢弃租用的地址，不得自动向替代服务转发凭据。

仅处理请求的工作进程按需启动。监听 `ctx.signal` 并在 `dispose()` 中释放会话。停用或替换插件会回收工作进程及其进程组，独立脱离进程组的子进程不在保障范围内。
