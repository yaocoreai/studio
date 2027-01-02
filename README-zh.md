# Studio

[English](README.md)

Studio 在浏览器或桌面工作台中打开本地文件和目录。相同的 Markdown、HTML 和 JSON 文件可以继续用其他工具编辑。

## 快速开始

使用 Node.js 24 或更高版本以及 npm。

```sh
npm install -g @yaocoreai/studio
stu .
```

运行 `stu` 查看帮助。用 `stu ./report.md` 单独打开文件，不加载父目录的项目环境。用 `stu client start` 启动选定的桌面客户端。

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

## 文档

- [使用指南](docs/guide.mx/zh-CN.mdx)
- [插件功能](docs/features.mx/zh-CN.mdx)
- [设计思想](docs/philosophy.mx/zh-CN.mdx)
- [架构与职责](docs/architecture.mx/zh-CN.md)
- [跨视图弹出层](docs/plugin-development.mx/zh-CN.mdx#跨视图弹出层)
- [插件开发](docs/plugin-development.mx/zh-CN.mdx)
- [运行时契约](docs/runtime.mx/zh-CN.mdx)
- [权限与隐私](docs/security.mx/zh-CN.mdx)
- [命令参考](docs/cli.mx/zh-CN.mdx)
- [独立发行版](docs/distribution.mx/zh-CN.mdx)
- [测试策略](docs/testing.mx/zh-CN.md)
