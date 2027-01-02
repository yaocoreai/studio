# 选择验证范围

从覆盖当前行为的最小检查开始。使用 Node.js 24，在已安装依赖的源码仓库根目录执行。使用临时 HOME、TMPDIR、浏览器配置和虚构数据。

| 修改范围 | 命令 | 覆盖内容 |
|---|---|---|
| 快速检查 | `npm test` | 源码检查，无需构建 |
| 插件 | `npm run test:plugin -- git` | 所属插件的集成测试，略过耗时用例。没有独立或关联集成测试的插件运行契约测试。 |
| 指定路径 | `npm run test:changed -- plugins/git/server.mjs` | 按路径选择。不传路径时检查已暂存、未暂存和新增文件。未知范围回退到集成测试。 |
| 公开接口 | `npm run test:contracts` | 授权、替代提供方、请求范围和 SDK |
| 文档 | `npm run docs && npm run test:docs` | 生成命令与离线参考，检查链接和示例 |
| 集成 | `npm run test:integration` | 增量构建和完整集成回归，包含慢用例 |
| 浏览器 | `npm run test:e2e` | 串行验证浏览器流程，包含开发和内置模式 |
| 发布 | `npm run verify` | 类型检查、完整构建、集成和浏览器测试 |

单独运行浏览器用例可用 `npm run test:changed -- tests/e2e/documentation.test.mjs`。业务测试放在 `plugins/ID/tests/integration` 或 `plugins/ID/tests/e2e`。跨插件行为放在 `tests/integration` 或 `tests/e2e`。文件使用 `.test.mjs` 后缀。

命令定义维护在 `packages/cli/commands.mjs`，公共章节维护在 docs，离线专用示例放在 `tools/manuals`。改动后运行 `npm run docs`，生成中英文开发指南和独立开发包说明。

启动、安装和签名改动另跑 `npm run test:startup`。桌面端专项验证需要对应平台环境。

## 独立发行版离线验证

在已安装开发依赖的源码仓库根目录执行。使用干净的构建输出目录和临时 HOME、TMPDIR。首次准备前，将 `npm_config_registry` 设为可信 npm 镜像的 HTTPS 地址，不要在地址中加入凭据。准备阶段还需要访问锁文件指定的直接下载地址，例如 SheetJS。以下命令适用于 macOS 和 Linux。已有工具包时，直接将 KIT 设为其绝对路径并跳过前两行。

```sh
npm run build:core
KIT="$(pwd)/$(npm pack ./studio-core --ignore-scripts --silent)"
npm run cache:distribution -- "$KIT"
npm run cache:distribution:check -- "$KIT"
npm run test:distribution -- "$KIT" --offline --browser
```

准备命令用 npm 安装工具包、默认插件和浏览器测试依赖，禁用安装脚本，并在新的临时目录中强制离线重装。插件使用各自的锁文件和 `npm ci` 校验包完整性。校验还会检查本机二进制依赖、SDK 类型和 React 编译。仅使用可信的工具包，校验会执行其中的 CLI。

日常复用时保持相同的镜像地址和缓存目录。只检查缓存可单独运行第四行，无需启动浏览器。最后一行强制 npm 离线，执行签名构建、验签和浏览器测试，需要本机 Chrome。默认缓存位于 `node_modules/.cache/studio-distribution`。需要跨 `npm ci` 或 CI 任务复用时，将 `STUDIO_DISTRIBUTION_CACHE` 设为 node_modules 外的专用绝对路径。按操作系统、CPU、Linux libc、Node.js 和 npm 版本隔离缓存。更换工具包、依赖、锁文件、镜像或平台后重新准备。出现 `ENOTCACHED` 或缺少本机依赖时，恢复镜像访问并重新运行准备命令。

## 桌面开发

在源码仓库执行 `npm ci` 后，按需选择一种启动方式。

| 命令 | 行为 |
|---|---|
| `npm run dev` | 监听源码，在终端打印浏览器地址。 |
| `npm run dev:desktop` | 自动构建并监听源码，用 Launcher 打开当前目录。 |
| `npm run dev:desktop -- -w /path/to/project -p 5174` | 监听本仓库源码，同时在指定端口打开另一项目目录。 |
| `npm run start:desktop -- -w .` | 直接打开已有构建，不监听。尚未构建时先运行一次 `npm run build`。 |

不指定目录时，`start:desktop` 遵循 Launcher 的启动偏好。桌面开发使用独立的终端会话，重复启动同一目标时复用兼容的开发窗口。更新前请保存编辑。前端改动会刷新视图，后端重启时保留端口，用新的一次性凭证重新打开窗口。

在 macOS 上关闭开发窗口会停止监听。Windows 和 Linux 使用可用的应用模式浏览器，找不到时回退到默认浏览器。可在终端按 Ctrl+C 停止监听，浏览器管理的窗口可能需要另行关闭。

## 其他源码命令

用 `npm run` 查看脚本清单，用 `npm run cli -- --help` 查看本地 Studio CLI 帮助。首次构建后，可用 `npm run build:incremental` 复用未变化的产物，或用 `npm run build:plugin -- PATH` 构建指定目录下的扩展。

用 `npm run docs:check` 只读检查生成文档，`npm run typecheck` 检查 TypeScript，`npm run test:architecture` 检查框架边界。

性能测试按需运行。用 `npm run bench:discovery` 测量资源查找。完成构建后，可用 Chrome 运行 `npm run bench:explorer -- --trace` 或 `npm run bench:stress -- tree 1000`。压力测试也支持 `tabs 10` 和 `text 1` 等场景。

[跨插件验收](../acceptance.mx/zh-CN.mdx) · [架构](../architecture.mx/zh-CN.md)
