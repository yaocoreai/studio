# Studio 版本历史 · Release history

[中文](#中文) · [English](#english)

## 中文

### [1.0.1](https://github.com/yaocoreai/studio/releases/tag/1.0.1) · 插件开发工具与自定义格式

- **桌面版**内置 Node.js、React、React DOM、TypeScript、esbuild 和 SDK 类型声明。可以离线创建、编译和部署 React 模板插件。
- **npm 版**按需准备开发工具。运行 `studio extension toolchain --dry-run --json` 查看状态。若为 `missing`，运行 `studio extension toolchain`，同一用户的多个项目可复用缓存。检测不到 Node.js 或 npm 时，建议安装带 npm 的 Node.js 24 或更高版本。
- **独立发行版**可在 `distribution.json` 中将 `toolchain` 设为 `bundled`（默认）或 `on-demand`。两种模式都包含插件 SDK。维护者可[准备并校验离线缓存](docs/testing.mx/zh-CN.md)，再验证签名发行版。
- **自定义格式**新增[文件与目录开发教程](docs/custom-formats.mx/zh-CN.mdx)。示例展示如何用同一个 `.xxx` 后缀打开文件和目录、编辑并保存内容，以及在版本冲突时保留草稿。项目中的 Agent 可从 `AGENTS.md` 找到随 Studio 安装的完整示例。

### [1.0.0](https://github.com/yaocoreai/studio/releases/tag/1.0.0) · 首个正式版

- 直接打开已有文件夹，在工作台中使用交互文档、画布、任务看板和文件预览。提供 macOS、Windows、Linux 桌面安装包与 npm 命令行工具。
- 用 `studio extension create brief --tab` 创建项目标签页。用户可授予或撤销文件夹开发信任，控制后续本地构建的自动批准。
- 资源管理器区分空目录和内容被隐藏的目录，按只读状态提供操作。目录被替换后，文件监听可自动恢复。
- 密码提示明确区分不同用途。用户解锁保险库不会授予 AI 访问原文的权限。

## English

### [1.0.1](https://github.com/yaocoreai/studio/releases/tag/1.0.1) · Plugin tools and custom formats

- **Desktop** includes Node.js, React, React DOM, TypeScript, esbuild and SDK declarations. Create, build and deploy React starter plugins offline.
- **npm** installs development tools on demand. Check `studio extension toolchain --dry-run --json`. If the status is `missing`, run `studio extension toolchain` to prepare a cache shared across your projects. If Node.js or npm is unavailable, install Node.js 24 or later with npm.
- **Independent distributions** can set `toolchain` in `distribution.json` to `bundled` (default) or `on-demand`. Both include the plugin SDK. Maintainers can [prepare and check an offline cache](docs/testing.mx/en.md) before verifying signed builds.
- **Custom formats** now have a [file and directory tutorial](docs/custom-formats.mx/en.mdx). Its runnable examples open both resource types with the same `.xxx` suffix, edit and save content, and retain drafts on revision conflicts. Agents can follow the workspace `AGENTS.md` to find the installed examples.

### [1.0.0](https://github.com/yaocoreai/studio/releases/tag/1.0.0) · First stable release

- Open existing folders and work with interactive documents, canvases, task boards and file previews. Studio ships desktop installers for macOS, Windows and Linux alongside the npm CLI.
- Create a project tab with `studio extension create brief --tab`. Grant or revoke folder trust to control automatic approval of subsequent local builds.
- Explorer distinguishes empty folders from folders with hidden contents, offers actions appropriate to read-only access and resumes watching replaced directories.
- Password prompts identify which password to enter. Unlocking the vault does not grant AI access to originals.
