# 桌面启动器

用 `npm run dev:desktop` 在桌面窗口中开发并监听源码。已有构建时，用 `npm run start:desktop -- -w .` 打开当前目录，不启动监听。 [桌面开发](../../docs/testing.mx/zh-CN.md)

桌面安装包内置 Node.js，无需另装 Node.js 或 npm。macOS 打开 DMG，将 Studio Desktop 拖到「应用程序」。Windows 运行 EXE 后从开始菜单启动。Debian 或 Ubuntu 用软件安装器打开 DEB，从应用菜单启动。卸载独立版请用系统应用管理工具，macOS 可移除应用。

已有 CLI 时，按需用 `studio launcher install` 安装个人快捷方式，使用 `studio launcher status --json` 检查，使用 `studio launcher uninstall` 移除。Windows 使用开始菜单，Linux 使用 XDG 应用菜单。窗口模式在 Windows 上查找 Edge 或 Chrome，在 Linux 上查找 Chromium、Chrome 或 Edge，找不到时使用默认浏览器。可用 `--browser` 指定默认浏览器。Linux 需要 xdg-utils 和 Zenity 或 KDialog。系统协议注册仅支持 macOS。

在目标系统和架构上准备 Node.js 24、项目依赖与构建工具。运行 `npm run package:desktop`，在 `desktop-build/` 获取安装包和 SHA-256 文件。macOS 需要系统编译和签名工具，生成本地签名、未公证的 DMG 内应用。Windows 需要 Inno Setup 6.3 或更新版本，可用 ISCC 指定编译器路径。Linux 需要 dpkg-deb。必要时用 NODE_LICENSE 指定 Node.js 许可证。分发前应完成平台签名和真机验证。

在桌面启动器中，一个项目对应一个本地目录。点击资源管理器侧栏顶部的项目名或下拉箭头，可以切换项目或添加已有目录。项目超过六个时显示搜索框。「管理项目」直接打开设置中的「桌面启动器」。修改显示名和移除列表记录都不会改动磁盘目录。右键点击文件树空白处可对根目录执行文件操作。

用 `stu .` 在浏览器中打开当前目录。用 `stu client start` 启动个人选择的客户端。下列命令直接操作官方 Launcher，示例假定当前目录已存在并且可读。

```sh
stu launcher add .
stu launcher list
stu launcher startup fixed .
stu launcher start --window
```

首次未设置目录时，启动器要求选择目录。用 `stu launcher startup last` 恢复上次目录，或用 `stu launcher startup choose` 每次询问。用 `stu launcher rename . Notes` 修改显示名，用 `stu launcher move . 0` 置顶，用 `stu launcher remove .` 仅移除列表记录。目录失效时可重新定位。切换前保存草稿。目录列表和启动偏好由插件维护，不写入项目。

按需运行 `stu launcher install --window` 或 `stu launcher install --browser`。图标调用所选个人客户端，签名发行版则使用发行者指定的客户端。用 `stu launcher status --json` 检查安装状态，用 `stu launcher uninstall` 移除安装的图标。不要把带一次性凭证的启动链接发送给其他人。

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
