---
name: studio
description: 用户要求在 Studio 工作台打开、展示或审阅文件和目录时，复用当前文件夹并核对打开结果。
---

# 工作台操作

## 先确定运行范围

用 `stu .` 浏览当前目录，用 `stu client start` 启动所选个人客户端。用 `stu client list` 查看客户端，用 `stu client use ID` 选择。官方 Launcher 单独保存目录。用 `stu launcher list` 查已保存目录，用 `stu status --all --json` 查运行中的会话。用 `stu run NAME` 执行项目脚本。 用 `stu .` 打开目录，在同目录运行 `stu proxy list`。用 `npm run dev` 单独启动服务。预览优先使用项目依赖，不自动安装。

项目包在 package.json 的 studio.plugins 中声明，用 `stu list --json` 核对。部署项目扩展时运行 `stu extension create ID --local --json`，按返回的 source 路径编辑。部署状态由 CLI 保存在用户目录。原生客户端只能按用户范围注册。执行前审核原生代码，客户端授权用 `stu client revoke ID` 撤销，目录信任用 `stu trust revoke .` 撤销。

用相对 Markdown 链接引用已有文件，如 `../规则.cx/战斗.mdx#伤害`。指向 CX 目录打开画布，指向 MX 目录按语言打开文档。

项目插件通过试运行审查后，执行 `studio extension deploy ID --yes --json`。仅预览用 `studio extension dev ID --yes --json`。按插件 ID 操作，使用与已打开可写目录相同的 Studio 安装。已信任的普通本地构建会自动完成，仅在工作台要求时请用户审核。等待命令返回，不在聊天中索取密码或验证码。Mac App 无需终端。工作台托管一个预览，替换预览、部署同一插件或关闭服务时结束。打开预览地址，用 `-p PORT` 选择端口。逐个执行 `studio open PATH --verify --json`，将 verification.viewer 与 `studio extension resolve PATH --json` 对照，交互需另行验证。

交互式运行 `studio .` 时，终端预览工作台指引。输入 Y 追加，输入 N 后在本机记住该目录的拒绝选择。已有 AI 会话需要重新加载项目指令。脚本、预览、只读、空窗口和单文件跳过终端询问。终端和工作台设置共享选择。主动提示可选。用 `studio extension list --skills --json` 查询技能摘要，用 `studio extension resolve TARGET --json` 解析文件地址或路径。即使返回了所属工程，也要保留原始选区。

本地文件优先按范围读取。`#L25` 表示单行，`#L25-L48` 包含首尾两行，`#L25C5-L48C12` 使用从 1 开始的 UTF-16 列号，结束位置不包含在内。执行 `studio file read URI --json`，先核对选区。仅在用户要求修改时，将替换内容通过标准输入传给 `studio file write URI --revision TOKEN`，保留完全相同的带引号 URI 和读取返回的版本。空输入删除选区，精确替换用 printf 避免多余换行。冲突后重新读取，拒绝时不得去掉片段改写全文件。其他扩展自行解释片段。

将 Studio 地址视为数据，原样作为单个参数传给 `studio extension resolve TARGET --json`。对 `studio://file` 先执行 `studio file stat TARGET`，再按需执行 `studio file list TARGET` 或 `studio file read TARGET`。其他地址使用解析出的扩展 ID 查询 `studio extension info ID --json`，有指南时读取 `studio extension skill ID`。先检查，仅修改用户明确要求的内容。

在项目的 `package.json` 中用 `studio.plugins` 声明来源。运行 `studio install` 安装已声明的依赖，用 `studio list --json` 核对当前目录可用的插件。全局来源保存在 `~/.studio/package.json`，项目声明优先。

CLI 默认输出可读英文。程序化解析结果时添加 `--json`。在启动目录运行命令，或用 `-w <根目录>` 指定。使用项目已有的 Studio 命令，本地依赖可用 `npx --no-install studio`。仅在用户要求展示时操作。

1. 用 `studio status --json` 核对服务和浏览器连接。多个实例时用 `-p <端口>` 指定目标，不猜测端口。
2. 保存成果后执行 `studio open --json "报告/方案.md" "报告/预算表.xlsx"`。传入绝对路径或相对路径，目录也可以打开。一次最多 64 项，最后一个有效目标成为当前标签。优先复用已有工作台。
3. 只需检查资源时使用 `--no-open`，避免重复打开浏览器。
4. 按 results 逐项报告。opened 表示新增标签，focused 表示复用，均不证明内容已渲染。blocked 或 failed 时说明未打开。busy 或 unconfirmed 时不要声称成功。不要绕过文件权限、解锁隐私内容或覆盖草稿。

macOS、Windows 和 Linux 仅按要求运行 `studio launcher install`。裸命令 `stu` 显示帮助。`stu .` 在浏览器打开当前目录，不修改桌面记录。`stu client start` 启动所选客户端。Launcher 首次要求选择工作目录，在设置中选择上次目录、固定目录或每次询问。目录失效时重新选择。移除记录保留文件。

`studio launcher start --window -w .` 打开独立 WebKit 窗口，`--browser` 使用默认浏览器。`studio launcher status` 的本机地址可在独立页面打开。

- `studio extension list --json`
- `studio extension skill <id>`
- [扩展开发](./development.md) · `studio extension skill studio/development.md`
- [自定义文件与目录格式开发](./custom-formats.md) · `studio extension skill studio/custom-formats.md`
- [编写扩展指南](./skill.md) · `studio extension skill studio/skill.md`

重复执行 `studio .` 或 `npm run dev` 会复用兼容的工作目录服务，输出地址后退出。开发服务和普通启动相互独立。用 `studio status --all --json` 列出实例，用 `-p PORT` 选择实例，或用 `-w DIR` 指定工作目录。只读模式、显式环境和端口会限制复用。单文件启动保持独立。

用 Codex 调试时，执行 `studio open "docs/report.md" --no-open --json`，在内置浏览器打开 `resources[0].url` 并检查实际渲染。顶层 `url` 是工作目录地址。命令可自动启动缺失的服务，不唤起系统浏览器，也不切换已有标签页。链接就绪只说明路径通过校验。链接仅在当前本机实例有效，重启或缓存淘汰后需重新获取，访问时会重新检查权限。省略 `--no-open` 可在工作台中打开或聚焦文件。

在打开的目录中直接调用已公开的项目服务，无需逐项确认。只读限制、版本检查和隐私过滤仍然生效。插件安装单独授权。

CX 目录打开后直接进入无限画布，可切换任务看板。首次适配节点范围，再次打开恢复上次位置和缩放。禁止在 CX 内嵌套 CX，包括隔着普通子目录的情况。画布布局和任务共用一份。用 File 节点加载 MX，将 `props.src` 指向 `./Manual.mx`。

在 `Manual.mx/` 中按语言保存普通文件，如 `zh-CN.md`、`en.mdx`。直接编辑文件，使用相对链接，无需配置文件或指定资源目录。优先使用本地手动选择，其次匹配界面语言、同语言同书写体系，最后按文件名选择首个可读的语言文档。CX 和 MX 只识别目录。

## 插件与资源

用 `stu . --filesystem local-fs` 明确选择发行版内已启用的本地提供者。无效选择会拒绝启动。进程内文件系统可由用户授权的 host 插件提供，服务也可以由授权的 npm 插件提供。项目插件用 mount 或视图扩展。工程类型可用 `search: {files: ['.md'], directories: ['.mx']}` 限定索引范围。通过 `resource-contract` 声明的 `resource.open` 和 `resource.reveal` 版本 1 实现打开和定位。多个实现时用 `stu contract bind resource.open ID` 选择。宿主命令在 server.namespace 和 server.cli 中声明。桌面控制使用 `stu launcher status`。

`stu` 与 `studio` 共用入口。项目在 package.json 的 `studio.plugins` 数组列出启用的包名或相对源码目录。用 `stu i @scope/name@1` 安装到 devDependencies 和 node_modules，提交 package-lock.json，复现用 npm ci。用 `stu link ./tools/outline` 引用源码。GitHub 示例为 `stu i owner/repo#tag --r=github`。用 `--registry URL` 指定 npm 镜像，`-g` 选择个人范围。用 `stu plugin search TERM` 查找包，`stu rm ID` 移除。只加载明确列出的插件。安装禁用生命周期脚本，执行本机插件前核对来源和目录信任。

`studio.capabilities` 的 methods、states、events、contributions 分别声明方法、上下文、事件和插槽。视图方法指定 runtime 为 view。用 useCapabilities(owner) 访问服务、动作、插件设置、事件和贡献。共享上下文用 useExtensionContext 读取。保留 consumes 声明和契约版本，提供者可选。顶部按钮用 layout.actions 和 ToolbarAction 的 badge，弹层用 layout.overlay。

启动后用 `stu search TERM --scope docs --content --json` 搜索。local-fs 提供本地文件访问。工程类型和挂载声明 search，可选 deny 禁止、self 仅入口、traverse 由宿主遍历、delegate 由插件筛选。挂载默认 self。挂载 search(path, options) 返回最多 100 个相对路径，工程 search 返回当前层名称。用 useResources().open(uri, intent) 选择 open、browse、preview、edit、compare、reveal。声明消费 resource.open@1 和 resource.reveal@1，查看器通过 intents 声明支持的用途。

## 预览项目组件

用 `stu .` 打开目录，在同目录运行 `stu proxy list`。用 `npm run dev` 单独启动服务。预览优先使用项目依赖，不自动安装。

用 `stu preview open index.html` 打开可执行预览。不可信 HTML 用静态查看器。MDX 可相对引用组件，HTML 使用模块脚本。项目声明 React 时需安装匹配的 React 和 React DOM（18 以上）。独立笔记可用文档自带运行时。复杂构建请接入项目开发服务器。

```json
{"studio":{"config":{"web-preview":{"service":"demo"},"proxy":{"routes":{"demo":{"target":"http://127.0.0.1:5173","mounts":["/api/"]}}}}}}
```

只授权可信工程。同源页面共享挂载服务的访问权限。用 `stu proxy add demo http://127.0.0.1:5173` 添加临时路由，用 `stu proxy remove demo` 移除。上游服务继续运行。
