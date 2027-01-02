---
name: sitenera
description: 通过已授权的 Sitenera 地址编辑默认语言的线上条目字段与页面区块。
---

# Sitenera

在可写窗口连接 Service，用户为目标站点单独开启 Codex 访问。不要在对话中索取密钥。连接同一个 Studio 实例，原样保留 URI 和编码。逐级列出 content、模块、条目，读取 fields.json 字段或 page.json 区块。仅修改完整 JSON 对象中用户指定的内容。使用该 URI 返回的版本写入，写后重新读取。写入直接影响线上 CMS，不会部署静态站。遇到冲突、超时、拒绝或脱敏值先停止核对，禁止盲目重试。访客记录、发布与凭据不在此通道内。

```sh
studio file list "$CONTENT_URI" --json
studio file list "$MODULE_URI" --json
studio file list "$ENTRY_URI" --json
studio file read "$URI" --json
studio file write "$URI" --revision "$REVISION" --json < edited.json
studio file read "$URI" --json
```

nextCursor → `studio file list "$MODULE_URI" --cursor "$NEXT_CURSOR" --json`

MCP · studio.call · list / read / write · payload.cursor / payload.text / payload.revision

themes 是本地源码，remote-themes 是线上主题源码，写入后者保存草稿。snapshot.json 只读。主题文件按原 URI 和版本写入完整文本。执行主题或发布前需分别核对并取得明确同意。

```sh
studio file list "$ROOT/remote-themes" --json
studio-sitenera review "$ROOT" "$THEME" --source "$SOURCE" --webunit "$WEBUNIT" --service "$API"
```

可在工程「主题开发与发布」中预览、构建和部署。私有原生服务仅供用户通过界面使用。不要索取 Cloudflare 令牌。

在「主题开发与发布」选择主题，点击「检查资源」。可预览图片、字体和音视频。添加文件会先保存到工程的主题 assets 目录。未下载的文件可下载，未上传的文件可上传到同 ID 的可编辑草稿，已在线的文件不重复同步。勾选待同步文件后核对操作及覆盖清单。同步逐个执行并回读，失败或取消后保留已完成的操作，请重新检查资源。

新建的 `.sitenera` 目录只有 `project.json`，内容为 `{"version":3}`。可以新建网站、用 HTTPS Service 地址和站点 ID 连接已有网站，或导入工程配置、工程 ZIP、含 `package.json` 的源码 ZIP。本地网站首次打开编辑器时生成起始页面和 `themes/`。导入系统源码时创建 `source/`，不自动安装依赖或运行源码。已有 v2 工程直接打开，不自动迁移。请勿手动修改 `sync.json`。可写比对仅持久化已确认一致的源码和资源摘要，按 Service、站点和主题隔离。缺少基准时保留本地差异。

点击「准备源码与环境」检查本地环境。Git 导入只在 project.json 保存 `source.repository` 和可选的 `source.ref`。仅在 source/ 不存在时，经确认从官方 GitHub 或不含凭据的 HTTPS 仓库克隆，可选分支、标签或完整提交哈希。私有仓库请先手动检出。保留已有源码和 node_modules。缺少依赖目录时在临时目录安装，有 package-lock.json 时执行 npm ci，否则执行 npm install，禁用生命周期脚本。依赖变更需手动更新。在线主题预览和构建优先使用工程内的 WebUnit。

准备好源码并信任工作进程后，可在工程中启动、停止、重启和查看近期诊断日志。静态工程只启动本地 Web 主题预览。连接已有网站时，CMS 和公开接口使用线上 Service，预览里的表单等请求可能写入线上数据，连接本身不会启动本地后端。将 `service.mode` 设为 `local` 时，Web 和 Service 使用动态回环端口，共用 standalone 进程，启动时可能初始化或迁移本地数据库。将 `admin.mode` 设为 `local` 可在独立的动态端口运行 Admin。请从项目面板打开链接。Studio 代理为每个会话分配隔离的 Web 和 Admin 地址，本地管理接口与 Admin 同源。未启用代理时使用回环直连地址。请在 macOS 或 Linux 使用 Node 24 和兼容的 standalone 源码。仅运行可信源码，关闭视图会释放进程。

本地 Service 可单独点击「初始化数据库」，或启动 Web 时自动执行 WebUnit 迁移并写入初始数据。SQLite 位于 `source/apps/service/runtime/sqlite/default.sqlite`。升级前请备份已有数据。Web + Service 显示待安装时，直接在工程内创建网站，域名使用 `localhost`。无需启动 Admin，建站后可按需启动后台。连接线上 Service 时不提供本地数据库操作。 本地运行需要普通文件 source/.env.standalone，ZIP 导入会排除环境文件。可以手动检查服务状态。Web 停止或异常退出时会同时停止关联的本地 Admin，重启 Web 时保留 Admin。

自动部署时先准备 WebUnit 源码并登录 Wrangler。在工程面板保存 Cloudflare 账户 ID 和网站域名（`cloudflare.accountId`、`cloudflare.domain`，不填 `workers`），检查并发布全部 Worker。使用已激活区域的空闲域名。插件创建或复用同名 D1、KV、R2 和队列，在临时目录生成绑定，运行 WebUnit 数据库迁移和种子脚本，配置 Worker 路由。SSG 还会准备 Pages 和代理 DNS 记录，已安装的网站选择「发布全部 Worker + Pages」，授权后自动读取已发布的 CMS 快照与工程主题，构建 SSG，复核变更并发布至托管 Pages 的 main 分支。同域 API 使用 Service 路由。连接网站前，发布全部 Worker 时检查并确认检测到的单站 SQLite 内容和公开媒体。连接后部署跳过本地 CMS 数据，需要提交时手动选择导入或模型同步。首次部署时在工程中填写网站名称、语言、货币和管理员信息。Studio 使用已检查的域名，将密码一次性提交给 WebUnit，不保存密码。已安装网站自动跳过建站。重启后在同一台电脑打开工程，选择「继续上次部署」，检查输入后继续。输入变化后需重新检查。后续一键部署分别比较 Worker 源码、数据库迁移脚本、公开 CMS 数据和 Pages 输入。共享代码变化可能影响两个 Worker。无变化的组件跳过发布或迁移。更新已跟踪的 Worker 或 Pages 生产版本前会核对线上版本，冲突时请在 Cloudflare 核实。自动迁移仅在对应线上记录仍与上次导入的校验值一致时更新页面、翻译、SEO 和公开自定义数据。公开模型条目按顶层字段合并，D1 保存上次共同值的哈希。列表或对象按一个字段处理。仅本地修改时更新网站，仅线上修改时在同步或自动迁移期间回写本地 SQLite。选择「同步 CMS 模型和条目」可单独同步，无需发布。Studio 按逻辑名称匹配公开模型，先双向补齐模型和公开字段，再同步条目。D1 保存共同定义的哈希。遇到结构冲突、不兼容的定义或删除操作时，点击「对比定义」，选择保留本地或线上定义、恢复缺失定义或确认移除。有数据的字段和非空模型受保护。变更类型时，选择要保留的定义并点击「预览转换」，核对目标数据库和逐条转换结果。无法直接转换的值需填写 JSON 替代值，然后点击「备份并转换」。原字段定义和原值保存在被修改数据库的 `studio_cms_field_backups` 和 `studio_cms_field_values` 表中。该数据库内的写入失败时一起回滚。任一端发生变化后需重新预览。打开「字段迁移备份」，选择数据库并预览恢复结果。对比当前定义和原定义，逐项选择保留当前值或使用备份值。定义变化需单独确认。恢复前自动备份，保留新增条目，不重建已删除条目。旧备份缺少迁移结果时，差异值需手动确认。恢复本地数据不会自动发布。引用关系和不支持的存储结构需要单独迁移。移除定义会保留物理列和表。恢复定义后再次同步可补回缺失的内容。两端匹配的公开模型会双向复制新增条目，保留原 ID 和共有公开字段的默认语言值。同一字段修改不一致或缺少基准且值不同时，保留两端各自的值，其余字段继续同步。工程按模型、条目 ID 和字段列出前 50 个冲突。点击「对比字段」并确认运行源码后，可选择保留本地、保留线上或手动合并，结果应用到两端。非文本值使用 JSON。期间值有变动时需要重新对比。删除仅自动应用到有同步基准且未修改的另一端副本。发生删除冲突或无法验证原条目时，选择「对比条目」，再恢复两端条目或确认删除。关联页面、子条目、其他内容的引用和未同步字段值可能阻止删除。插件在本机记录进度，回执丢失时核对 Worker 部署标记和 D1 迁移记录。待发布的 Pages 需重新授权访问 CMS。临时 SSG 产物按需重建。上传中断后会核对生产部署记录，仍在发布时请等待确认再重试。迁移可单独重试。「连接已部署网站 + Pages」只重试连接与静态发布，不重复迁移或部署 Worker。迁移包含公开模块页面（含草稿）、多语言、SEO、公开自定义数据及公开模型条目。自动补齐缺失模块、兼容字段和数据列，保留线上独有字段，并按模型和 ID 匹配条目，跳过其他页面已占用的路径。结构不兼容或其他数据冲突会中止数据库批次。默认文件存储 `source/apps/service/runtime/files/objects` 中就绪的公开 CMS 媒体会按条件创建到 R2，读回验证后才写入 D1。数据库失败时已验证对象可留待重试。账户、密钥和私有文件不在迁移范围。

版本 3 工程在 `cloudflare` 下设置 `accountId`、HTTPS 网站地址 `origin`、CMS 站点 ID `siteId` 和 `workers`。各项填写 Worker 名称，SSR 用 `web` 合并部署 Web 和 Service，SSG 用 `service` 单独部署接口，`admin` 可独立选配。先准备源码、资源绑定、私有配置并在本机登录 Wrangler。检查并发布后授权访问 CMS，验证成功才切换线上网站。完成安装或取消授权后可单独连接，无需重复发布。静态 Web 在连接后通过主题面板单独发布到 Pages。

连接后可在主题和内容编辑之间切换，SSR 预览保持运行。选择「编辑源码」即可先编辑，检查输入后启动预览。主题工作区并排显示文件树、源码编辑器和 SSR 实时预览。电脑和手机视口分别为 1280 和 390 CSS 像素。开启「定位源码」后，点击预览中的 Astro 元素即可跳至模板的起始标签，选择源码可高亮预览中的对应实例。关闭定位可正常测试链接和表单。请先保存草稿。定位仅在本地 SSR 中使用 WebUnit 的 Astro 编译器，客户端动态内容可能定位到外层元素。点击「保存到本地」或按 Ctrl/Cmd+S 写入 themes/，运行中的预览自动跟随已保存的修改，包括 Codex 的修改。草稿与外部修改冲突时，请先复制草稿再放弃编辑。独立静态网站通过 Web 启动同一工作区。通过「发布网站」配置 Cloudflare 或检查发布计划，确认目标后发布。「高级选项」提供 WebUnit 设置、进程管理、单独构建、CMS 迁移、备份和 Codex 授权。收起后仍可撤销已开启的访问权限。

在运行中的 SSR 预览里点击 Astro 元素。已连接网站在高级选项中允许读取，独立静态工程在 Web 面板单独授权。选择「复制预览选区地址」。将 ROOT 设为工程 URI，运行 `studio-sitenera selection "$ROOT" --json` 或 `studio file read "$ROOT/selection.json" --json`。CLI 和 MCP 只读资源返回元素标签、从零开始的实例序号、源码 URI、从 1 开始的行号与 UTF-16 列号（不含结束位置），以及渲染该页时的 CMS 字段。查看 `binding.kind` 和 `binding.target`。直接引用 CMS 时会返回字段名和 URI。样式和布局用 `source.uri`，复杂表达式需先核对源码。授权写入且 `binding.writable` 为真时，使用选区命令返回的 revision，将一个同类型 JSON 标量通过标准输入传给 `studio-sitenera edit "$ROOT" --revision "$REV" --json`，可修改绑定字段或主题固定文案。独立静态工程的「允许修改选中元素」开放所选源码文件和关联 JSON 文档，后者只允许修改绑定字段。线上字段须匹配授权语言和当前渲染值。预览跟踪文件和已发布 CMS 快照，编辑不会自动发布草稿。换选元素后重新读取，刷新、停止、撤权或到期后旧选区失效。

选中图片后查看 `binding.image`、`target`、`field` 和 `storage`。使用选区版本执行 `studio-sitenera image "$ROOT" --revision "$REV" --json < photo.png`，标准输入为 PNG、JPEG、GIF、WebP 或 AVIF 原始字节，最大 8 MiB。支持 img 的 src 和内联单背景图中的主题路径、直接绑定的 CMS 地址字段。WebUnit 的 `assetUrl(findAsset(payload, hero))` 绑定保留 `asset.image` 引用并更新 ID，独立静态工程的媒体保存在 `resources/local/`。主题图片和独立静态工程的 URL 字段按内容摘要在 `binding.assetRoot` 下保存图片，更新所选源码或字段。线上主题先上传到草稿。线上 CMS 也可先读取字段版本，再执行 `studio file write "$FIELD_URI" --binary --revision "$FIELD_REV" --json`。需开启「允许上传 CMS 图片」并批准两项传输，支持单个可写存储源和同源上传。外部样式表、响应式图片集和复杂表达式需手动核对。保留原图，引用更新失败时可能留下未使用的新图。

主题装修使用工程配置的 Service 和本地 WebUnit 渲染器，无需启动 Admin。SSR 预览期间 Studio 每 5 秒检查主题版本和已发布的 CMS 快照，CLI 预览也会轮询。两者均以当前系统用户身份自动运行本地和 Service 更新的代码，请仅预览可信主题。本地已修改或首次比对存在差异时优先使用本地版本，未修改项跟随 Service 更新，已有文件不会被覆盖。缺失的二进制资源在有写入权限时自动下载。不会自动上传。Studio 在窗口重新获得焦点时也会检查更新。每次 SSG 构建重新读取线上最新已发布的 CMS 快照。仅内容更新时无需重新审核主题，部署产物必须与当前快照匹配。

将 `studio file list "$ROOT/resources" --json` 返回的主题资源目录 URI 设为 `$ASSETS`。用 `studio-sitenera assets status "$ASSETS"` 查询同一主题下的目录或文件。将 `status` 换成 `upload`、`download` 或 `sync` 预览操作及覆盖项，确认后用返回的 `approval` 追加 `--approve "$APPROVAL"` 重跑。每次写入均检查权限与版本，失败即停止，保留已完成项。单文件用 `studio file write "$URI" --revision "$REV" --sync auto` 下载本地缺失项、将本地差异上传至草稿或跳过相同文件。同步不会发布网站。

工程面板将本地或线上主题的图片、字体和媒体同步到 SSR 预览、SSG 构建、ZIP 和 Pages。二进制资源单文件上限 8 MiB，总计 24 MiB。从 `$ROOT/resources` 列出资源，每个二进制文件只用一个 `$ROOT/themes/THEME_ID/assets/PATH` 地址。`studio file stat URI --json` 返回版本和状态。未下载（not-downloaded）表示只有线上有，未上传（not-uploaded）表示本地新增或与线上不同，已在线（online）表示本地和线上内容一致。线上指 Service 草稿，上传不会发布网站。

按需选择操作，每次使用上次返回的最新版本。仅新建时使用 `--revision new`。读取优先返回本地内容，不自动保存。下载只允许本地不存在的文件。上传需明确授权，且同 ID 的线上主题可编辑。替换已有文件要求 Service 支持 multipart 的 replace=true。失败时先复查两端。MCP 使用 stat 和 read，写入时传 payload.encoding 为 base64、payload.revision 和标准 Base64 的 payload.text。同步时传 payload.sync 为 download 或 upload，payload.text 为空字符串。

```sh
studio file list "$ROOT/resources" --json
studio file stat "$URI" --json
studio file read "$URI" --binary > preview.png
studio file write "$URI" --revision "$REVISION" --sync download --json
studio file write "$URI" --revision "$REVISION" --binary --json < edited.png
studio file write "$URI" --revision "$REVISION" --sync upload --json
```
