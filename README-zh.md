# Studio

[English](README.md)

**在 Codex 里说出需求，在 Studio 里用上自己的工具。**

Studio 是为人和 AI Agent 设计的本地工作台与知识库。你可以像用笔记软件一样写作、整理资料，也可以让 Agent 读懂你的文件，为这个文件夹做一个专属界面。

比如，把每天导出的订单变成一张会更新的经营报表。今天你在右侧核对毛利，明天把新文件放进来，还是打开同一个标签页。

| 欢迎 | 资源管理器 | 设置 |
| :---: | :---: | :---: |
| [![欢迎](docs/screenshots/home-zh-CN.png)](docs/screenshots/home-zh-CN.png) | [![资源管理器](docs/screenshots/notes-zh-CN.png)](docs/screenshots/notes-zh-CN.png) | [![设置](docs/screenshots/settings-zh-CN.png)](docs/screenshots/settings-zh-CN.png) |
| **隐私库解锁** | **Codex · 整理周报** | **WorkBuddy · 运营控制台** |
| [![隐私库解锁](docs/screenshots/lock-zh-CN.png)](docs/screenshots/lock-zh-CN.png) | [![Codex · 整理周报](docs/screenshots/codex-zh-CN.png)](docs/screenshots/codex-zh-CN.png) | [![WorkBuddy · 运营控制台](docs/screenshots/workbuddy-zh-CN.png)](docs/screenshots/workbuddy-zh-CN.png) |

*Codex 和 WorkBuddy 对话为模拟场景，使用虚构数据。点击截图可查看大图。*

## 打开你的第一个文件夹

**[下载桌面版](https://github.com/yaocoreai/studio/releases/tag/1.0.1)**，安装后选择已有目录。无需导入笔记，也无需另装 Node.js。

[macOS Apple Silicon](https://github.com/yaocoreai/studio/releases/download/1.0.1/Studio-1.0.1-darwin-arm64.dmg) · [Windows x64](https://github.com/yaocoreai/studio/releases/download/1.0.1/Studio-1.0.1-win32-x64.exe) · [Debian / Ubuntu x64](https://github.com/yaocoreai/studio/releases/download/1.0.1/Studio-1.0.1-linux-x64.deb)

### 在 Codex 里试一次

用 **Node.js 24 或更高版本和 npm** 安装命令行版。在希望 Agent 操作的文件夹里启动 Studio。

```sh
npm install -g https://github.com/yaocoreai/studio/releases/download/1.0.1/yaocoreai-studio-1.0.1.tgz
studio .
```

默认只输出本地地址。想同时打开系统默认浏览器，运行 `studio . --open`。

将终端输出的本地地址放进 Codex 桌面端的内置浏览器。第一次打开文件夹时，预览并按需将工作台指南加入 `AGENTS.md`，让 Agent 自己找到开发说明。也可以用 Claude Code、WorkBuddy 等能执行本地命令的工具，浏览器支持取决于客户端。

## 从一句话到每天都能用的经营控制台

先把[虚构订单示例](examples/sales)复制到一个新目录，在这个目录打开 Codex 和 Studio。试着说：

> 用 Studio 给当前项目做个只读经营控制台，放在资源管理器右侧。读取 orders 里的 JSON 订单，销售额和成本的单位是美分。按天展示销售额、毛利和订单数，能按日期筛选，列出重复和无效记录。文件有变化就更新。帮我部署，用示例数据在浏览器里对账，发现问题就修好。

**想让 Agent 一次做好？** 首次预览工作台指南时，开启「信任本地插件构建」并确认一次。以后让 Agent 改报表、调布局或增加普通标签页，重启后也不用重复批准。构建依赖会以你的系统账号运行，只在可信目录里开启。隐私解锁和新增高权限仍需单独确认。[设置与撤销](docs/guide.mx/zh-CN.mdx)

Agent 可以自行查开发指南、写插件和测试。简单日报页可以直接用 `--tab` 模板，无需额外安装依赖。这个经营控制台使用 React，申请读取权限和文件列表、读取、变更通知服务。浏览器验收需要 Agent 能操作浏览器。

**打开 Sales，先看两笔被排除的记录。** 第三行订单重复，第四行金额无效。其余三笔合计销售额 212 美元，毛利 121 美元。选中 4 月 2 日，毛利变成 38 美元。

再选回全部日期，把 `c.json` 复制进 `orders/`。不用刷新，销售额变成 **337 美元**，毛利变成 **191 美元**。这就是下图中实际运行的示例。

[查看实测截图](docs/screenshots/sales.png) · [直接运行示例](examples/sales/README.md) · [插件源码](examples/plugins/sales-desk) · [浏览器验收脚本](tests/independent/sales.mjs)

下一次可以接着说「把物流成本也扣掉，单独标出亏损的日子」。原来的代码留在项目里，Agent 可以在同一个工具上继续改。

## 你还可以把哪些工作放进来？

**把笔记变成每周回顾。** 平时用 Markdown 写会议记录，在画布上推进任务。周五让 Agent 从你选定的记录里整理完成项、风险和待确认的问题。把周报和原始记录并排打开，逐项核对后再分享。[使用指南](docs/guide.mx/zh-CN.mdx)

**让素材目录变成审片台。** 先用资源管理器浏览脚本、图片和视频。再让 Agent 写一个项目视图，按镜头排列旁白、素材和修改意见。需要转码或渲染时，另行接入并授权相应工具。[插件能力](docs/features.mx/zh-CN.mdx)

**让不同文件拥有自己的界面。** 把常用指标放在首页，把完整报表放进独立标签页，或给特定后缀的文件夹做专用查看器。Agent 可以使用 Studio 的公共组件和插件接口实现这些界面。[插件开发指南](docs/plugin-development.mx/zh-CN.mdx)

## 哪些内容可以交给 AI，由你决定

处理客户反馈前，先用词库和正则匹配联系方式，也可以确认后让本机 Ollama 或可信的兼容模型复核剩余文本。检查命中项，再将敏感字段加密入库。你可以临时查看原文，Studio 的普通读取接口仍返回脱敏内容。

**先处理原件，再开放工作目录。** 创建隐私库不会自动改写已有明文。外部 Agent 如果有系统文件或屏幕访问权限，仍可能读到原件或看到你展示的内容。将原件放在 Agent 无权访问的位置，只把核对过的副本交给它。[隐私与模型设置](plugins/privacy/docs/behavior.mx/zh-CN.mdx)

<details>
<summary>开发者指南 · 架构、插件、信任与 AI 自动发现</summary>

## 工作原理

文件和目录是资源。插件提供语义、视图和操作。Core 通过 `shell.root` 挂载一个布局。可选查看器缺失时，在访问规则允许的范围内保留普通浏览。

优先复用已有工具，业务规则由资源所属插件维护。独立提供方通过公共契约协作，内置插件和第三方插件共用公开 SDK。[嵌入应用](docs/plugin-development.mx/zh-CN.mdx#自动嵌入运行时)可独立运行，在宿主中按授权委托部分界面操作。

## 个人插件与项目插件

在启动目录的 `package.json` 中用 `studio.plugins` 声明项目插件的包名或相对目录。个人插件使用 `~/.studio/package.json`。安装前检查来源和依赖。

```sh
stu plugin search markdown
stu i PACKAGE
studio extension list --sources --json
```

将 `PACKAGE` 替换为已审查的 npm 包名。在开发目录运行 `studio extension create hello-card --ui` 创建插件。

## 信任与隐私

Server Worker 使用当前系统用户的权限执行。授权前请审查构建产物。用户在可信视图中解锁不会授予 AI 或第三方插件解密权限。必要的过滤和授权检查始终生效。

## AI 自动发现

使用 `studio extension skill studio` 阅读工作台指南。自动发现可以按需开启。下方托管区块只定位指南，不授予权限。

```markdown
<!-- studio:begin -->
Use local paths for files. For studio:// resources or managed projects, run `studio extension resolve <target> --json`.
For project tools, editors and plugin development, read `studio extension skill studio/development.md`. Use project scope unless global scope is requested.
Read `studio extension skill studio` for workbench commands. Discover capabilities with `studio extension list --skills --json`. Read only the relevant guide with `studio extension skill <id>` or `studio extension skill <id>/<guide>.md`.
<!-- studio:end -->
```

## 开发

```sh
npm ci
npm run dev
npm test
npm run test:plugin -- git
```

用 `npm run dev:desktop` 在桌面窗口中开发并监听源码。已有构建时，用 `npm run start:desktop -- -w .` 打开当前目录，不启动监听。

在源码仓库根目录执行以上命令。运行检查前可用 Ctrl+C 停止开发进程。

</details>

## 文档

- [版本历史](VERSIONS.md)
- [使用指南](docs/guide.mx/zh-CN.mdx)
- [插件功能](docs/features.mx/zh-CN.mdx)
- [设计思想](docs/philosophy.mx/zh-CN.mdx)
- [架构与职责](docs/architecture.mx/zh-CN.md)
- [跨视图弹出层](docs/plugin-development.mx/zh-CN.mdx#跨视图弹出层)
- [插件开发](docs/plugin-development.mx/zh-CN.mdx)
- [自定义文件与目录格式开发](docs/custom-formats.mx/zh-CN.mdx)
- [运行时契约](docs/runtime.mx/zh-CN.mdx)
- [权限与隐私](docs/security.mx/zh-CN.mdx)
- [命令参考](docs/cli.mx/zh-CN.mdx)
- [独立发行版](docs/distribution.mx/zh-CN.mdx)
- [测试策略](docs/testing.mx/zh-CN.md)

## 未来展望

我们希望下一次打开项目时，你能更容易地找到已有工具、比较 Agent 修改前后的界面，并在需要时恢复旧版本。另一个方向是让日报、素材处理等重复任务有可查看的执行记录和失败重试。
