# Studio 架构与使用边界

查询契约和应用状态时，保持一个终端运行 `stu .`，在另一个终端的同一目录执行查询。

[English](en.md) · [快速开始](../../README-zh.md) · [运行时契约](../runtime.mx/zh-CN.mdx) · [插件开发教程](../plugin-development.mx/zh-CN.mdx)

## 从哪个入口开始

| 需求 | 入口 | 由谁负责 |
| --- | --- | --- |
| 浏览项目目录 | `stu .` | CLI 启动浏览器工作台 |
| 查看单个文件 | `stu ./report.md` | 文件服务，跳过父目录的项目环境 |
| 回到笔记目录 | `stu client start` | 用户选中的客户端 |
| 运行已有脚本 | `stu run dev` | 项目 package.json 中的 npm 脚本 |
| 代理本机服务 | `stu proxy list` | `proxy` |
| 让智能体浏览器展示文件 | `stu open ./report.md --no-open --json` | 在同一台机器上打开返回的 `resources[0].url` |

`stu` 和 `studio` 共用命令入口。裸命令显示帮助。启动位置用于解析相对路径，普通目录无需建立 Studio 配置目录。用 `stu status --all --json` 区分多个会话。浏览器标签可以复用兼容服务，每个标签保留自己的草稿。切换前请先保存。关闭标签后，终端启动的服务由原终端管理。

## 发行组合

[最小预设](../../presets/minimal.json) 不包含插件。[默认预设](../../presets/default.json) 提供工作台。[桌面预设](../../presets/desktop.json) 还声明随包客户端和默认选择。布局占用 `shell.root`，没有布局时仍可使用服务和 CLI。下表列出默认组合，其他发行版可以选择自己的实现。

| 插件 | 职责 |
| --- | --- |
| `layout` | 导航、设置、主题与浮层 |
| `dashboard` | 首页及小组件网格 |
| `explorer` | 文件树、标签、历史和资源操作 |
| `authorization` | 终端验证与信任审核 |
| `privacy-contract` | 资源隐私契约定义 |
| `resource-contract` | 打开与定位资源的契约定义 |
| `privacy` | 脱敏、加解密、隐私库和受保护的读取 |
| `files` | 文件识别、查看器和编辑器 |
| `web-contract` | 网页模块契约 |
| `service-contract` | 服务发现契约 |
| `proxy` | 代理本机服务 |
| `web-preview` | 预览项目组件 |
| `canvas` | 无限画布与任务看板 |
| `multilingual` | 多语言文档与版本选择 |
| `mdx` | MDX 组件预览 |
| `git` | 仓库状态、历史与版本管理 |
| `sitenera` | 站点工程、主题和授权的 CMS 资源 |
| `local-fs` | 本地文件系统提供者与搜索 |
| `language-de` | 界面语言 |
| `language-en` | 界面语言 |
| `language-ja` | 界面语言 |
| `language-ko` | 界面语言 |
| `language-zh-cn` | 界面语言 |
| `theme-zinc` | 默认主题 |

## 安装、发现和授权

1. 项目在 `package.json` 的 `studio.plugins` 数组中声明 npm 包名或相对源码目录。开发时用 `stu link ./tools/example`，安装 npm 开发依赖用 `stu i @scope/name@1`，GitHub 来源用 `stu i owner/repo#tag --r=github`。示例名称需换成核实过的包。提交 package.json 和 package-lock.json，用 `npm ci` 复现锁定的依赖树。
2. 用 `stu list --json` 检查包来源。个人安装加 `-g`，声明位于 `~/.studio/package.json`。同名时项目声明优先。Studio 只读取所选启动目录的项目配置，不向父目录查找。
3. 用 `stu extension list --json` 查看工作台扩展，用 `stu extension list --skills --json` 查看指南。走扩展部署流程时，执行 `stu extension create ID --local --json`，打开返回的源码目录，编辑 package.json 中的 studio 对象。用 `stu extension deploy ID --local --dry-run` 检查计划，审核后再部署。项目部署记录由 CLI 维护，位于 `~/.studio/projects/<hash>`，按规范化后的目录路径区分。
4. 执行 `stu trust .` 前检查原生代码。永久目录信任包含后续变更，用 `stu trust revoke .` 撤销。原生客户端按审核过的版本单独授权。阅读指南、浏览目录和声明契约均不会自动取得执行权限。

## 资源和插件边界

文档里的 `./aaa.md#intro` 以引用它的文档为基准，保留片段。用 `stu extension resolve TARGET --json` 查找托管资源的负责插件，用 `stu resolve TARGET --base URI` 解析地址。文件服务处理本地路径和 `studio://file` 地址。挂载插件提供下层资源，查看器按解析结果和文件版本工作。没有匹配的工程提供者时，名为 `demo.github` 的目录仍可按普通目录访问。

启动工作台后用 `stu search TERM --scope docs --content --json` 搜索。工程和挂载可声明 `deny` 拒绝搜索、`self` 仅搜索入口、`traverse` 允许框架遍历、`delegate` 交由提供者搜索。挂载默认采用 `self`。每次进入下层资源都要遵守对应提供者的范围限制。

需要返回结果时用方法，共享当前值用状态，通知变化用事件，向插槽添加界面用贡献。版本化契约描述可替换实现必须满足的条件。用 `studio.contracts` 定义，用 `provides[].implements` 声明实现，用 `consumes` 声明消费。先运行 `stu contract providers resource.open` 查看实现，再用 `stu contract bind resource.open ID` 选择。可选能力缺失时，界面应关闭相应操作。绑定不会绕过权限。

隐私能力按资源判断。提供脱敏、加密和解密操作前检查 `privacy.resource` 和 `privacy.get-capabilities`。检测、授权、写入分别处理。写入前确认范围并复查文件版本。详见[隐私验收](../../plugins/privacy/docs/privacy-acceptance.mx/zh-CN.mdx)。

### 替换工作台布局

在 `studio.contributes.slots` 声明可渲染的 `shell.root`。根视图贡献 ID 可以与插件 ID 不同。布局选择使用贡献 ID，`useStudio().shellOwner` 返回实际插件 ID。开发信任不自动批准根视图。公共弹窗和查看器设置分别默认使用提供方的 `show-prompt` 和 `open-settings` 操作。也可通过组件属性传入已声明的操作或版本化契约。受信任的命令桥仅供具有对应授权的视图使用。

系统语言先匹配已启用的语言贡献，再回退到内置语言。插件可在 `studio.resources` 声明 `skill/SKILL.fr-CA.md`、`skill/SKILL.fr.md`，按地区、语言、默认指南顺序读取。终端本身的提示只读取发行版词典。

## 文档、画布和应用

单篇阅读优先用 Markdown。多语言目录 `Manual.mx/` 直接保存 `en.md`、`zh-CN.mdx` 等普通文件。优先使用手动选择，再匹配界面语言，最后回退到可读版本。CX 提供无限画布和任务看板，恢复上次视口，可以引用 MX，禁止嵌套 CX。交互示例保持自包含。复杂展示用独立 HTML，需要长期连接或游戏调试时使用独立应用。通过 npm scripts 或项目 CLI 独立启动。

## 客户端与签名

用 `stu client list`、`stu client use ID`、`stu client start` 查看、选择和启动个人客户端。`stu launcher start` 单次指定官方实现。官方启动器在 `~/.studio/data/launcher/settings.json` 保存目录列表。首次选择目录，后续可恢复上次目录、固定目录或每次询问。移除记录会保留磁盘文件。终端打开项目不会改写该列表。

原生客户端拥有当前用户的系统权限。在用户范围安装并审核代码。用 `stu client revoke ID` 撤销后续授权，用 `stu client disable ID` 禁用启动。签名应用在构建时选定集成模块，个人偏好无法替换该模块。详见[原生客户端指南](../../clients/launcher/README-zh.md)和[独立 Orbit 验收](../../tests/macos/orbit.test.mjs)。本机临时签名不包含 Developer ID 签名和苹果公证。

[框架思想](../philosophy.mx/zh-CN.mdx) · [运行时](../runtime.mx/zh-CN.mdx) · [安全](../security.mx/zh-CN.mdx) · [命令](../cli.mx/zh-CN.mdx) · [发行版](../distribution.mx/zh-CN.mdx) · [测试](../testing.mx/zh-CN.md)
