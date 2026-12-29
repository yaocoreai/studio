# Studio

[English](README.md) · **简体中文**

Studio 把本地文件夹变成知识工作台。你可以直接预览和编辑文件，把文档、图片和思维导图放在同一张画布上，再用看板跟踪任务。

在资源管理器中聚焦文件后按空格可快速预览，用方向键切换同目录文件。标签栏右侧的三点菜单提供「标签模式」（默认）、「差异模式」和「画布模式」。差异模式可对比两个已打开文件的已保存版本。画布模式可在同一张画布上排列和编辑已打开的普通文件。

在 Markdown、MDX 和 HTML 预览中，点击 `#章节` 可在当前页定位。点击 `./指南.md#章节` 这样的相对链接并确认后，资源管理器会打开或激活对应标签页。在交互文档工程中，工程内文件会在当前画布打开，已有窗口会置前并居中，工程外文件交给资源管理器打开。


在资源管理器或 AI 文档的文件树中，按 ⌘/Ctrl 点选、Shift 连选、⌘/Ctrl+Shift 追加范围。⌘/Ctrl+A 选择展开分支中的可选项，Esc 取消多选。右键选中项进行批量操作。拖到同一棵树的目录默认移动，按 Option/Ctrl 或跨树拖动默认复制。拖到画布可排列文件，外部文件需先确认复制到 AI 工程。

在资源树中右键选择「复制地址」或「属性」。按住 ⌘ 或 Ctrl 点选多个资源，再选择「复制 AI 操作指令」。剪贴板每行一个 Studio 地址，末尾只附一次 `studio extension skill studio`。已保存的文本可复制选区地址，例如 `studio://file/dev/game/main.ts#L25-L48`。文档工程的扩展 ID 为 `document`，使用 `studio extension skill document` 查询指南。

本地文件优先按范围读取。`#L25` 表示单行，`#L25-L48` 包含首尾两行，`#L25C5-L48C12` 使用从 1 开始的 UTF-16 列号，结束位置不包含在内。执行 `studio file read URI --json`，先核对选区。仅在用户要求修改时，将替换内容通过标准输入传给 `studio file write URI --revision TOKEN`，保留完全相同的带引号 URI 和读取返回的版本。空输入删除选区，精确替换用 printf 避免多余换行。冲突后重新读取，拒绝时不得去掉片段改写全文件。其他扩展自行解释片段。

UX 与 AX 是两个独立插件。在项目文件侧栏的「目录操作」菜单（⋯）中新建页面、导入文件或粘贴。AX 还可选择源页面和语言，将原文复制到如 `index-zh.mdx` 的文件中，再单独翻译。两者都把导入的附件放在 `asset/`，MDX 放在项目根目录。

UX 默认打开画布。首页固定为 `index.mdx`，主题规范单独保存在 `theme.mdx`。顶部「播放」从首页最新版开始，窗口「从此页播放」从当前选中的版本开始。「编辑」在原画布窗口内打开 Files 源码编辑器，保存后点「预览」回到所选图片版本。图片和热区直接渲染。新建页面、重命名、文件属性和热区设置使用工作台统一弹出层。热区默认隐藏，可用眼睛图标显示。画布仅展示 `index.json` 的 `canvas.lines` 中独立配置的关系线。返回时恢复本次播放中上一页的版本和滚动位置。框选的热区重叠时会提示。UX 文件树保护三个根文件，移动或删除其他文件前会检查页面各版本、主题链接、画布节点和看板附件的引用。除主题外，根目录中的 MDX 各用一个 `json ux-page` 代码块描述一个页面。窗口按图片比例显示最新版。可在标题栏切换或导入版本，框选点击区域后选择目标页面。点击热区即可定位目标页面。图片存放在 `asset/`，版本和相对坐标热区保存在各页面内。项目、画布布局、手动连线和看板共用 `index.json` 的版本，保存时保留其他分区。

## 快速开始

安装 Node.js 24 或更高版本，在终端进入要打开的目录。

```sh
npm install -g @yaocoreai/studio
cd "/路径/我的项目"
studio .
```

浏览器会自动打开。Studio 默认在启动时跟随主机系统语言。未支持的语言（包括繁体中文）回退到英语。手动选择优先，直到在「设置 → 外观 → 语言」中重新选择「跟随系统」。按 `Ctrl+C` 停止服务。

macOS 可选安装 `~/Applications/Studio.app`，重复安装可切换模式。

- `studio app install` 默认用浏览器打开，等同于 `studio app install --browser`。
- `studio app install --window` 使用系统 WebKit 独立窗口，窗口使用临时网站数据。可通过 Studio 菜单复制目录地址或在浏览器打开。


- 点击在线卡片地址复制本机链接，或用 `studio app status` 查看。粘贴到同一台 Mac 的 Codex 浏览器即可独立访问该目录。链接仅在服务运行时有效，不含 App 管理权限。各页面独立保留草稿，保存时检查文件版本。
- `studio app uninstall` 只移除启动器。更换 Node.js 或 Studio 安装路径后重新安装启动器。

| 常用操作 | 命令 |
| --- | --- |
| 打开指定目录 | `studio -w "/路径/项目"` |
| 只读浏览 | `studio . --readonly` |
| 查看环境和扩展 | `studio doctor` |
| 查看命令帮助 | `studio --help` |

Studio 直接使用操作系统文件系统。运行 `studio` 打开空窗口，`studio .` 打开当前目录，`studio ./report.md` 打开文件。绝对路径与对应的 `studio://file` 地址指向同一对象。当前目录只用于解析相对路径，允许访问目录外的绝对路径。单文件以父目录为解析基准，不加载父目录的项目环境。空窗口没有相对路径基准。权限、隐私过滤、只读和版本检查对所有路径生效。

重复执行 `studio .` 或 `npm run dev` 会复用兼容的工作目录服务，输出地址后退出。开发服务和普通启动相互独立。用 `studio status --all --json` 列出实例，用 `-p PORT` 选择实例，或用 `-w DIR` 指定工作目录。只读模式、显式环境和端口会限制复用。单文件启动保持独立。

用 Codex 调试时，执行 `studio open "docs/report.md" --no-open --json`，在内置浏览器打开 `resources[0].url` 并检查实际渲染。顶层 `url` 是工作目录地址。命令可自动启动缺失的服务，不唤起系统浏览器，也不切换已有标签页。链接就绪只说明路径通过校验。链接仅在当前本机实例有效，重启或缓存淘汰后需重新获取，访问时会重新检查权限。省略 `--no-open` 可在工作台中打开或聚焦文件。

**隐私提醒**　创建隐私库不会自动处理已有明文。把资料交给 AI 前，先执行字段脱敏并检查实际发送的内容。解锁隐私库不会授予 AI 解密权限。

## 工作台与扩展

使用 `studio extension create my-plugin --local` 在 `.studio/plugins/my-plugin/` 创建源码。使用 `--global` 时源码位于 `~/.studio/plugins/my-plugin/`。在 Studio 源码仓库执行 `npm run dev`，按提示信任源码和构建依赖后即可预览，无需安装。正常启动只使用已安装和内置的插件。

文件夹窗口会自动识别本地插件的安装、更新和卸载，包括首次创建或移除 `.studio/extensions.lock.json`，无需重启。窗口设置和存储位置保持不变。正式 App 只加载已安装的插件包。运行 `npm run dev` 时，在 `.studio/plugins/` 新增源码会提示确认信任，删除源码目录会结束预览。若有未保存的编辑，请先保存以便刷新视图。

`npm run dev` 在终端输出本地地址，默认不打开浏览器。按 Ctrl+C 停止服务。关闭浏览器标签页会保留终端开发服务。npm 意外退出时，启动器会停止本次构建和服务子进程。源码变更通过文件系统通知检测，每 30 秒补查一次。通知不可用时回退到轮询。

安装与部署按内容摘要复用 `~/.studio/store/<digest>/` 下的产物。项目的 `.studio/extensions.lock.json` 和回滚快照只保留安装记录，各环境分别授权。卸载保留共享产物和开发源码。不会自动移动旧目录，请在原位置保留备份。

用 `studio extension store list` 查看各产物的字节数、安装引用、回滚引用和可释放空间。用 `studio extension store prune --dry-run` 预览后，再用 `studio extension store prune` 手动清理无引用产物。三个命令都支持 `--json`。没有自动清理。停用的插件和可回滚快照都会保留产物，卸载后也可能有快照引用。

Studio 在发布产物前将环境登记到 `~/.studio/store-index.json`。清理时会获取共享写锁，重新读取全局环境、已登记的锁文件和回滚快照。未纳入索引管理的产物会保留。索引损坏、存储卷无法核实或产物校验失败时停止清理。移动或复制项目后，请先以可写模式打开新位置再清理，Studio 无法发现未打开过的副本。

使用[内置版本插件](plugins/git/README-zh.md)时，点击仓库的 `.git` 目录即可在右侧标签页查看更改、批量暂存、提交、拉取、推送、管理分支和标签。

版本插件在深浅主题下使用图标和文字区分进行中、成功、警告、失败、取消和暂停。历史中的上下箭头表示当前分支相对上游待推送和待拉取的提交。

资源管理器按需打开标签。普通标签保留视图和缓存直到关闭。切换标签不会按数量或时间淘汰视图。变更或权限调整使相关缓存失效，受保护内容不参与复用。

首次进入 `.git` 时读取仓库。macOS 和 Windows 上，保留的本地视图通过系统目录通知标记缓存失效。隐藏期间不执行 Git 查询，返回时未收到变更的列表页直接复用缓存。监听不可用、中断或视图被回收后重新读取。可见时按变更和 Git 操作自动刷新，也可手动刷新。资源管理器不显示变更标记。

构建和开发日志默认使用英文。运行 `npm run dev` 或 `studio .`，在资源管理器中打开 `.git`。在可写文件夹中，内置「版本」插件直接可用。可在「设置 → 版本」中撤销或恢复原生执行权限。

默认组合包含 `layout`、`dashboard`、`explorer`、`privacy`、`files`、`document`、`git` 和 `ux`。Core 提供文件服务、快捷键派发、权限校验和根插槽 `shell.root`。布局挂载界面，资源管理器展示目录树。移除布局后仍可使用后台服务和 CLI。官方与第三方扩展共用公开契约，实际权限取决于声明、授权和发行配置。

普通启动以 `~/.studio/` 为基础。仅当存在 `.studio/extensions.lock.json` 时叠加项目扩展，同 ID 的项目记录优先。空目录或没有锁文件的项目 `.studio` 保持原样。链接或损坏的锁文件会报错。默认扩展直接从程序安装目录加载，不复制到用户或项目目录。扩展管理默认写入全局环境，只有显式指定 `--local` 才写入项目。

在「设置 → 扩展 → 布局 → 导航」选择启动页面。各扩展设置底部的「开发者」分组先列「开发者接口」，再列「AI 操作指南」。只有已启用且附带指南的扩展显示第二项。查看指南不会修改项目。到「设置 → 通用 → 工作台」预览和选择写入 `AGENTS.md` 的内容。

用 `studio extension list --json` 发现扩展，用 `studio extension resolve TARGET --json` 查询资源归属，用 `studio extension skill ID` 阅读指南。独立扩展用 `studio extension create vendor --ui` 创建，安装依赖后用 `studio extension build vendor` 构建。环境内的源码预览和部署使用 `studio extension dev` 和 `studio extension deploy`，发行组合使用 `studio distribution build`。

## 插件安全诊断

如果用户主目录经过符号链接，Studio 会先解析主目录的真实路径，再定位 `~/.studio`。环境目录本身仍须是真实目录。

执行 `studio doctor --security` 可在不启动插件的情况下检查已安装插件。加 `--global` 只查全局环境，加 `--json` 输出可解析的报告。普通 `studio doctor` 也包含报告。请结合 `active` 判断是否生效，`services` 表示按声明和授权可用的宿主服务，停用的插件也会列出。

- `blocked` 表示文件无法验证、入口无效、安装包身份冲突或授权不一致。请核对安装记录和可信备份，`--yes` 无法跳过检查。
- `review` 标出敏感权限、新增授权或可能替换的视图。确认前请核对发布者和插件用途。`notice` 提示待授权或历史记录不可用。
- `clear` 表示本次检查未发现异常。静态诊断不能证明插件安全，文件和安装记录同时被修改时可能无法识别。

安装前执行 `studio extension install PACKAGE --dry-run`，更新前执行 `studio extension update ID --dry-run`。核对拟授予的权限后再使用 `--yes`。工具包和批量更新复用相同检查。更新后如有对应的事务快照，报告会列出相比上一版新增的授权。

内容和版本均未改变时，更新会保留上次回退快照。单独批量更新扩展时跳过工具包成员。用 `studio extension update ID --dry-run` 核对将移除的成员。批量更新有失败项时返回非零退出码。回退会校验备份文件和授权，不会自动授予本机信任。恢复复制的项目后可用 `studio doctor --security` 核对状态。

## 全局更新

用 npm 全局安装的 Studio 执行 `studio update --dry-run` 预演。执行 `studio update` 安装 npm 的 latest 版本，并按原有模式刷新已安装的 macOS 启动器。保存工作后重启运行中的服务和窗口。

执行 `studio update --all --dry-run` 可同时检查全局第三方 npm 扩展和工具包。核对权限和工具包变更后执行 `studio update --all --yes`。本地部署的插件会跳过，工具包成员按清单更新。主程序、已安装的启动器和本次涉及的全局扩展在同一事务中更新。准备阶段检查失败或缺少授权会取消整次更新。切换或最终校验失败时自动还原旧文件和安装记录。如进程中断，再次执行 `studio update` 会先处理未完成的事务，恢复后再执行更新。恢复失败时请保留恢复记录。项目扩展使用 `studio extension update ID --local` 单独更新。

更新进程、恢复进程或已登记的子进程仍在工作时，其他写入和恢复请求会被拒绝。中断后请用原全局安装执行 `studio update`。本次只处理恢复，未提交的事务还原旧版本，已提交的事务只完成清理。若文件发生变化或备份无法验证，请保留 `~/.studio/.updating/` 和 npm 暂存目录，排除冲突后重试。不要手动删除锁或备份。

## 扩展界面组件

在组件中心点击卡片标题进入 MDX 详情页。高级组件分组展示 `@studio/ui` 的 `AppTable`（别名 `DataTable`）、`AppForm`（`Form`）和 `AppDataView`（`DataView`）。示例使用本地数据，扩展负责权限检查、请求、持久化和校验。

AppForm 按表单自身宽度排版，默认在 40rem 以下显示一列，达到 40rem 后显示两列。layout.columns 和 columnSpan 的 sm 至 2xl 断点依次为 40、48、64、80、96rem。显式指定数字时列数固定。标准控件默认高 32px、字号 14px，紧凑模式下高 28px、字号 13px。

通过 `@studio/ui` 使用 Button、IconButton 和 Input。右键菜单用 `MoreMenu` 的 context 模式，悬停提示用 `ActionTooltip`，行内提示用 `InlineMessage` 的 alert 或 status 类型，折叠区用 `Disclosure`。菜单中的 `pickFiles` 只返回用户选择的文件。`downloadFile` 仅接收已准备好的 Blob 或数据地址，扩展负责权限与导出检查。

弹出层统一使用 `@studio/ui`。对话框使用 `Modal`、`DialogForm` 或 `ConfirmDialog`。侧栏使用 `Sheet`，传入 title、open、onOpenChange，可用 side 选择 left 或 right。抽屉使用 `Shadcn.Drawer`。锚定面板使用 `PopoverPanel`，非交互提示使用 `StatusOverlay`。短消息通过 `useStudio().notice` 由布局的 `NoticeHost` 展示。

通过 `settings.content` 提供设置页时，用 `@studio/ui` 的 `PreferenceGroup` 分组，`PreferenceRow` 排列标签、说明与控件，布尔选项使用 `PreferenceSwitch`。可选的 `description` 随标签显示。为输入框指定与 `htmlFor` 对应的 ID。

## AI 自动发现

默认的八个插件均提供中、英、德、日、韩五种语言的指南。用 `studio extension list --skills --json` 查找可用指南，再用 `studio extension skill explorer` 读取「资源」的操作步骤。直接查询无需开启自动发现。

项目插件通过试运行审查后，执行 `studio extension deploy ID --yes --json`。仅预览用 `studio extension dev ID --yes --json`。按插件 ID 操作，使用与已打开可写目录相同的 Studio 安装。已信任的普通本地构建会自动完成，仅在工作台要求时请用户审核。等待命令返回，不在聊天中索取密码或验证码。Mac App 无需终端。工作台托管一个预览，替换预览、部署同一插件或关闭服务时结束。打开预览地址，用 `-p PORT` 选择端口。逐个执行 `studio open PATH --verify --json`，将 verification.viewer 与 `studio extension resolve PATH --json` 对照，交互需另行验证。

工作台也处理单包安装 `studio extension install PACKAGE --local --yes`，确认前请核对目标范围。签名产品保留独立信任边界。自定义环境、集合、恢复和离线 CLI 操作保留终端认证。只有具备独占授权 `install.approve`、服务 `installReview` 和管理权限的发行版布局可以领取审批。工作台同时只处理一笔请求，最长两分钟。取消、源码变化、调用方断开、过期或审批视图被替换均会阻止授权。验证器单独检查安装包及已配置的验证因素，不继承工作台解锁状态。

交互式运行 `studio .` 时，终端预览工作台指引。输入 Y 追加，输入 N 后在本机记住该目录的拒绝选择。已有 AI 会话需要重新加载项目指令。脚本、预览、只读、空窗口和单文件跳过终端询问。终端和工作台设置共享选择。主动提示可选。用 `studio extension list --skills --json` 查询技能摘要，用 `studio extension resolve TARGET --json` 解析文件地址或路径。即使返回了所属工程，也要保留原始选区。

先用 `studio extension list --sources --json` 查找已有项目插件。`studio extension create inspector`、`studio extension dev inspector` 和 `studio extension deploy inspector` 默认指向当前项目。个人插件加 `--global`，独立包的 create 和 dev 加 `--standalone`。修改生成的 skill/SKILL.md，在返回的源码目录内审核并安装依赖。团队共享源码和依赖锁文件，审查后用 `npm ci` 安装。预览和部署可先用 `--dry-run` 查看计划，再交互确认。自动化需审核后显式使用 `--yes`。部署后已打开的目录会加载更新。用 `studio extension info inspector --local --json` 和 `studio extension skill inspector` 验证。

首次以可写方式在界面打开目录时，Studio 询问是否添加工作台指南。预览后确认才会写入当前目录的 `AGENTS.md`。拒绝只记录在本机。在「设置 → 通用 → 工作台」查看实际注入内容、主指南和子指南，独立开关工作台指南与各扩展主动技能。主动技能默认关闭，开启后只加入用途摘要和查询命令。关闭全部会移除托管区，保留区外原文。请手动修复残缺标记。未接入也能查询受信任且启用的扩展指南，或在资源管理器复制 Studio 地址和 AI 操作指令。

```sh
studio extension list --json
studio extension skill studio
studio extension skill studio/development.md
studio extension skill studio/skill.md
studio extension skill document
studio extension skill document/references/views.md
```

```markdown
<!-- studio:begin -->
Use local paths for files. For studio:// resources or managed projects, run `studio extension resolve <target> --json`.
For project tools, editors and plugin development, read `studio extension skill studio/development.md`. Use project scope unless global scope is requested.
Read `studio extension skill studio` for workbench commands. Discover capabilities with `studio extension list --skills --json`. Read only the relevant guide with `studio extension skill <id>` or `studio extension skill <id>/<guide>.md`.
<!-- studio:end -->
```

## 快捷键与命令面板

主、备用快捷键默认同时生效。按下并松开 `Alt+J`（macOS 为 `⌥J`），再按 `F` 查找文件、`P` 打开命令面板、`S` 打开设置。前缀提示只列出当前可用的后续按键。按 Esc、切换焦点或超时（默认 2 秒）取消。默认前缀在文本输入时让给编辑器。

可独立开关两列，在任一列录制单键组合或连续按键，修改前缀与等待时间，或测试宿主是否向 Studio 传递按键。前缀优先于同键单次操作。插件清单用 `primary` 或 `keys` 声明主键，`secondary` 声明备用键。连续按键写成 `Leader` 加空格和后续按键，处理函数只注册一次。

在工作台按 `Mod+P` 快速打开文件，输入文件名或路径，用方向键选择、Enter 打开、Escape 取消。空输入显示最近访问。`Mod+Shift+F` 也搜索目录。两者都只匹配名称和路径，不搜索正文。`Mod+Shift+P` 或 `Mod+K` 打开命令面板，可搜索当前已挂载的全局命令和来源视图命令。`Mod` 在 macOS 上通常是 ⌘，在其他平台上是 Ctrl。浏览器和系统可能保留部分快捷键。

进入「设置 → 快捷键」搜索插件、命令或组合键。点击键位即可录制。修改默认保存到当前环境，若该键已有项目覆盖，则仅修改该项目的覆盖。录制时按退格键清除绑定，按 Shift+退格键移除当前层级的覆盖，按 Esc 取消。项目覆盖优先于环境设置，然后使用清单默认值。当前视图优先，同作用域按覆盖层级、官方优先、ID 排序，冲突只执行一个。只读环境的改动不持久化。

插件注册示例见[使用与开发指南](docs/guide.ax/index-zh.mdx)。命令行执行 `studio docs keybindings --json` 可查看清单。

## 插件私有存储

编译视图通过 `@studio/sdk` 的 `pluginStorage(useStudio(), area)` 访问宿主分配的用户存储。每个插件独享 `config`（偏好）、`cache`（可重建的缓存）和 `data`（持久数据）。在清单的 `services` 声明 `pluginStorage`，在 `permissions` 声明 `plugin.storage.read`，写入与删除另需 `plugin.storage.write`。这些权限不提供目录文件访问。调用方无法指定插件 ID 或文件路径。

默认位置为 `~/.studio/plugin-storage/`。可在启动 Studio 前用 `STUDIO_PLUGIN_STORAGE_DIR` 指定现有磁盘目录，也可分别用 `STUDIO_PLUGIN_CONFIG_DIR`、`STUDIO_PLUGIN_CACHE_DIR`、`STUDIO_PLUGIN_DATA_DIR` 覆盖。使用目录和用户环境以外、没有符号链接的绝对目录。宿主在其下管理 `.studio-plugin-storage/<区域>/`。修改后重启服务，旧数据不会自动搬迁。详见 `studio docs sdk pluginStorage --json`。

## 资源查看器

Word 使用 docx-preview 隔离渲染，Excel 使用 SheetJS 后台解析并按需显示行列。模型和 ONLYOFFICE 可使用本机或远程 HTTP(S) 地址，建议优先选择 HTTPS 并逐次核对发送目标。

打开[格式预览示例](examples/format-preview/README-zh.md)，可对照查看图片、影音、办公文档和源码等九类样本。

插件开发示例包括[嵌套表单](examples/plugins/overlay-form/README-zh.md)、[Project Pulse](examples/plugins/project-pulse) 和 [Shopify 本地主题预览](examples/plugins/shopify/README-zh.md)。

DOCX、PPTX、XLSX 默认在本地预览。可在「设置 → 扩展 → 文件」保存可信的 ONLYOFFICE Docs 10.0 及以上服务地址，如 `https://office.example.com`。可填写 JWT 密钥，点击「测试连接」上传示例 DOCX 并验证返回的 PDF，测试不会保存配置。首次使用请在「设置 → 扩展 → 隐私」创建隐私库。保存密钥需授权加密，使用已保存密钥时需授权解密。未保存密钥时，服务端可使用 `STUDIO_ONLYOFFICE_JWT_SECRET`。关闭时移除已保存的密钥并清空地址后保存。每次发送完整文件前均需确认，服务端可能保留副本。Studio 直接上传至 `/converter/from-file`，从同一响应接收 PDF，转换过程不开放本地监听端口。服务不支持该接口时，仍可使用本地预览。

独立工程由 `project.types` 识别，`presentation` 默认是 `package`。资源管理器将它显示为一个资源，快速打开可选中工程，普通搜索不进入内部。需要显示子项的工程声明 `folder`。两者都保留 `dir: true`。右键「以文件夹方式打开」只改变当前标签页。未识别的目录仍可浏览，受保护资源仍受文件服务限制。

资源管理器通过 `resource.views` 提供基础文本编辑器和目录浏览器。用 `condition` 仅限定 `item.dir` 来注册通用视图。用 `match.dir` 和 `match.extensions` 注册指定后缀。临时选择、后缀默认项、匹配后缀的自动视图、通用默认项、通用自动视图依次生效。同一范围内按角色和顺序选择，空间使用 `fallback`。设置 → 通用 → 文件类型映射中的「所有文件」「所有目录」分别保留通用默认项。

## 文档

在 Studio 中打开 `docs/` 下的 `.ax` 工程即可阅读。下方链接直接打开中文正文。

- [使用与开发指南](docs/guide.ax/index-zh.mdx) · 目录、技能、插件开发、安装与更新
- [插件开发手册](docs/plugin-development.ax/index-zh.mdx) · 创建工程、编写视图、调试与交付
- [功能与验收说明](docs/features.ax/index-zh.mdx) · 文件格式、交互文档、隐私
- [运行时与验证](docs/runtime.ax/index-zh.mdx) · 公开 SDK、插槽、服务与权限
- [隐私专项验收记录](docs/privacy-acceptance.ax/index-zh.mdx) · 测试范围与结果

参与源码开发前请阅读 [AGENTS.md](AGENTS.md)，在仓库根目录运行 `npm ci` 和 `npm run dev`。

macOS App 和 `studio app start` 无参数启动时恢复最近一次成功接入的可写目录。记录缺失或目录已失效时打开空窗口。显式文件、目录和 URI 优先。单文件、只读访问、普通浏览器和仅在终端启动服务不会覆盖记录。无参数 `studio` 仍打开空窗口，`studio .` 打开当前目录。

npm CLI 和签名 App 共享本机实例发现和最近目录。相同路径与读写模式可复用兼容服务。显式端口、指定扩展环境和开发预览不参与自动匹配。不同签名产品保留独立的发行环境。切换通过一次性凭证连接目标服务，不传递隐私授权。App 服务切离且无人连接约 15 秒后回收，普通空闲超时约 30 分钟。终端服务由启动它的终端管理。使用 `studio app status` 查看路径、端口和实例来源。

macOS 启动器会沿用安装时选择的窗口或浏览器模式打开文件、目录和已确认的链接。`studio app start --window -w PATH` 接受文件或目录。外部 `studio://` 链接需确认并只读打开，忽略项目环境。维护者完成构建后可在已登录的 macOS 图形会话中运行 `npm run test:mac`，需要 Chrome、Xcode 命令行工具及辅助功能权限。验收通过 LaunchServices 定向打开临时应用，不改系统默认关联。

开发模式和 npm 安装版使用编译后的扩展产物。`npm run verify` 依次执行类型检查、集成测试和浏览器测试。完成构建后可用 `npm run test:startup` 单独验证开发模式冷启动与缓存命中、npm 安装版和签名发行版。测试使用隔离目录。

## 插件授权与加密

编译视图通过注册器调用隐私插件。用 `useAuthorization()` 请求授权，用 `useEncryption()` 加解密本插件的数据，用 `useSecrets()` 保管凭据，用 `usePrivacy()` 调用现有的内置规则检查、脱敏和文件保护窗口。普通存储只保存密文。隐私库独立保管密钥和凭据，更改普通存储目录不会搬迁隐私库。卸载后保留加密数据，删除隐私库会导致密文无法恢复。

请逐个确认 HTTPS 传输基址。文件传输授权允许在 15 分钟内提交 JSON 和上传文件，不附带 API 令牌。令牌授权允许读取、写入和删除 JSON 数据。授权前请核对插件和目标地址。

## 独立扩展与发行工具

运行 `studio extension create vendor --standalone` 只生成两份清单。加 `--ui` 生成根布局示例、公开类型和开发依赖。静态扩展可直接执行 `studio extension build vendor`、`studio extension verify vendor` 和 `studio extension pack vendor`。视图需要先在扩展内安装依赖。组合文件 distribution.json 中的 extensions 列出相对目录。用 `studio distribution dev distribution.json` 在临时目录联调。源码仓库执行 `npm run build:core` 生成独立工具包，离线说明在 studio-core/README.md。签名发行包使用独立可信公钥验证，签名发行包默认无目录启动，支持 `-w 目录`、`--readonly` 和 `--uri studio://vendor/add`。状态按签名者和产品 ID 隔离。

用 `studio extension resolve 目标 --json` 查询地址归属。扩展通过 skill 声明 skill/SKILL.md，用 resources 列出子指南。启用所属扩展后，按需读取 `studio extension skill vendor` 或 `studio extension skill vendor/theme.md`。不要将指南正文写入项目。

运行中的实例支持 `studio file read studio://file/绝对路径`。write 从标准输入读取正文，已有本地文件需传 `--revision`。Core 维护 studio://file，零扩展也执行文件权限、版本和过滤检查。隔离服务在 provides 声明 protocol、resourceOperation、输入输出和 expose。使用 `studio extension call vendor query --stdin` 或 `studio mcp` 调用已授权入口。MCP 仅提供 studio.discover、studio.skill 和 studio.call。

工程类型通过 `project.types` 中的 `tree: true` 选择托管目录，提供者声明 list 操作。视图声明 resource 服务和 read 权限，通过 `useResources().list({project: path})` 读取首层。子节点以 URI 继续展开。声明 acceptsUri 的视图可以用 `useResources().initialUri()` 获取启动地址。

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

### 可运行文档

`.ax` 工程是**目录**。入口为 `index.mdx` 或 `index.json` 的 `project.entry` 声明的工程内 MDX 路径。缺少 `index.json` 时，打开工程会临时展示入口，不自动写入文件。JS、TS、JSX、TSX 仅作为模块使用。

在工程目录安装浏览器依赖，例如 `npm install three`，再用 Studio 打开该目录。可以在 MDX 顶层写 `import { REVISION } from 'three'`，在正文中用 `{REVISION}` 展示版本。`js live`、`ts live`、`jsx live`、`tsx live` 代码块也能导入依赖，各自有独立的 DOM。普通代码块只展示源码。只预览可信文档。

交互文档扩展通过 esbuild 编译浏览器代码，支持相对路径、npm 子路径导出、CSS、JSON、`./model.glb?url` 等静态资源和 `new URL('./texture.png', import.meta.url)` 字面量。优先使用工程中版本一致且不低于 18 的 React 和 React DOM，否则使用内置运行时。保存源码依赖后自动刷新。安装缺失依赖后点「重试」。直接打开 MDX 也可以导入同级模块。

### 独立构建发行版

所有厂商共用 `studio distribution build distribution.json --sign-key /path/to/private.pem`。默认组合构建后使用 `dist/distribution.json`，其中包含预编译视图（studio.compiled、studio.chunks）和已整理的服务目录（serverRoot）。自定义组合直接指定各扩展源目录。服务端代码具有进程权限，只签署已审查的内容。

在目标平台按每个扩展的锁文件执行 npm ci。构建器将已安装的生产依赖、可用的可选依赖及嵌套版本复制到各自服务私有的 node_modules。构建工具放 devDependencies，运行时编译器放 dependencies，额外服务文件用 studio.serverFiles 列出相对路径。缺失必需包或使用链接依赖时构建失败。文档引用的 three 从文档工程解析。Core 不携带 MDX 编译器和 Three.js。

### 从扩展源码构建产品

每个扩展独立维护 package.json 和 package-lock.json。将 studio.type 设为 plugin，studio.manifest 设为 plugin.json。所有发行方共用源码编译器。可选的 studio.registration 从视图入口默认导出生成插槽，支持分块、已知界面文案翻译和构建时展开 capabilities.mjs。仅构建受信任的源码。开发依赖安装 TypeScript 和 esbuild。若需独立生成工具类样式，设置 studio.styles 为 src 等相对目录，并安装 tailwindcss 和 @tailwindcss/cli 4。

发行方的服务模块使用 @studio/sdk/server。签名产品通过已验证的运行时 CLI 启动。-w 接受文件或目录，--uri 接受 studio:// 地址。单文件以父目录为基准。用 -p PORT 指定运行实例，查询 extension list、info、resolve 和 skill，或对发行成员执行 enable、disable、uninstall。签名成员卸载记录在发行方配置中，保留原签名文件，可再次启用。发行运行时使用 --safe-mode 和 --public-key 检查验证器，追加 restore 在本地终端恢复。

独立验收执行 `npm run test:distribution -- /absolute/path/core.tgz --browser`。验收删除临时扩展源码后，使用签名发行版验证 Three.js。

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


调用 `projectFiles(studio, item.path).list('', signal, { metadata: true })` 可在一次列表请求中获取普通文件的可选字段 `size`（字节）、`modified` 和 `created`（Unix 毫秒）。需要 `read` 权限和 `list` 服务，无需工作台根路径。默认省略这些字段。目录、受保护条目和链接不返回这些信息，文件系统不提供创建时间时省略该字段。时间戳不能代替写入版本。


首次交互式打开目录时，输入 D 同时接入指南并信任本地开发，输入 Y 只添加指南。也可以在工作台指南预览中启用本地开发信任。工作台设置支持单独启用项目服务或授予父目录信任。构建依赖以当前系统用户权限执行，请仅信任审查过的目录。当前目录的决定优先于继承的信任。原生、全局和第三方安装仍需审核。开发信任不会解锁隐私内容。

发行包服务可显式向 CLI 和 MCP 开放项目操作，须声明相对项目路径和读写性质。宿主检查提供者身份、项目授权、参数、返回值和只读状态。资源视图用 `data-studio-check` 报告 pending、ready 或 failed。仅显示视图不能证明交互正确。只读的 `verify-resource` 可以在明确请求验证时提供诊断。

收到 PROJECT_CONFIRMATION_REQUIRED 时，在当前对话中说明项目及具体操作。用户同意后，两分钟内用完全相同的参数重试，CLI 加 --yes，MCP 加 confirmed=true。操作变更需重新询问。仅限普通项目数据，不能授权代码执行。

插件开发可使用 `@studio/sdk` 的 `useQuery`、`useViewLifecycle` 和 `useExtensionEvents`。运行 `studio docs sdk` 查看接口与示例。
