# Sitenera 线上内容

[English](README.md)

在可写的 Studio 窗口打开以 `.sitenera` 结尾的工程目录。线上工程的 `project.json` 示例见下方。使用实际的 HTTPS 服务地址和站点 ID，密钥只在 Privacy 中配置。

```json
{"version":3,"site":{"id":"11111111-2222-4333-8444-555555555555"},"service":{"url":"https://cms.example"}}
```

连接 Service 并批准站点访问。单独选择允许 Codex 读取或读写。授权覆盖该站点默认语言的所有条目字段及关联页面。选择具体条目后复制 AI 指令可指定编辑目标，授权范围仍是全站。保留视图打开，最长 10 分钟，可随时撤销。视图失联 5 秒后需重新授权。

在同一运行实例执行 `studio extension skill sitenera`。从复制的 `studio://sitenera/…/content` 逐级列出模块 ID、条目 ID 和文档，保留 URI 编码。按返回的 nextCursor 翻页。字段为 fields.json，有页面时还提供 page.json。CLI 和 MCP 操作见[使用指南](skill/SKILL.zh.md)。

写入会直接修改线上 CMS。提交完整 JSON 对象及同一 URI 最近读取的版本，写后回读。发生冲突或超时时先核对线上状态。此通道不提供访问密钥、访客记录、SSG 构建或 Cloudflare 发布。静态页面需要另行构建部署。

## 工程工作区

在「主题开发与发布」选择主题，点击「检查资源」。可预览图片、字体和音视频。添加文件会先保存到工程的主题 assets 目录。未下载的文件可下载，未上传的文件可上传到同 ID 的可编辑草稿，已在线的文件不重复同步。勾选待同步文件后核对操作及覆盖清单。同步逐个执行并回读，失败或取消后保留已完成的操作，请重新检查资源。

新建的 `.sitenera` 目录只有 `project.json`，内容为 `{"version":3}`。可以新建网站、用 HTTPS Service 地址和站点 ID 连接已有网站，或导入工程配置、工程 ZIP、含 `package.json` 的源码 ZIP。本地网站首次打开编辑器时生成起始页面和 `themes/`。导入系统源码时创建 `source/`，不自动安装依赖或运行源码。已有 v2 工程直接打开，不自动迁移。请勿手动修改 `sync.json`。可写比对仅持久化已确认一致的源码和资源摘要，按 Service、站点和主题隔离。缺少基准时保留本地差异。

点击「准备源码与环境」检查本地环境。Git 导入只在 project.json 保存 `source.repository` 和可选的 `source.ref`。仅在 source/ 不存在时，经确认从官方 GitHub 或不含凭据的 HTTPS 仓库克隆，可选分支、标签或完整提交哈希。私有仓库请先手动检出。保留已有源码和 node_modules。缺少依赖目录时在临时目录安装，有 package-lock.json 时执行 npm ci，否则执行 npm install，禁用生命周期脚本。依赖变更需手动更新。在线主题预览和构建优先使用工程内的 WebUnit。

准备好源码并信任工作进程后，可在工程中启动、停止、重启和查看近期诊断日志。静态工程只启动本地 Web 主题预览。连接已有网站时，CMS 和公开接口使用线上 Service，预览里的表单等请求可能写入线上数据，连接本身不会启动本地后端。将 `service.mode` 设为 `local` 时，Web 和 Service 使用动态回环端口，共用 standalone 进程，启动时可能初始化或迁移本地数据库。将 `admin.mode` 设为 `local` 可在独立的动态端口运行 Admin。请从项目面板打开链接。Studio 代理为每个会话分配隔离的 Web 和 Admin 地址，本地管理接口与 Admin 同源。未启用代理时使用回环直连地址。请在 macOS 或 Linux 使用 Node 24 和兼容的 standalone 源码。仅运行可信源码，关闭视图会释放进程。

本地 Service 可单独点击「初始化数据库」，或启动 Web 时自动执行 WebUnit 迁移并写入初始数据。SQLite 位于 `source/apps/service/runtime/sqlite/default.sqlite`。升级前请备份已有数据。Web + Service 显示待安装时，直接在工程内创建网站，域名使用 `localhost`。无需启动 Admin，建站后可按需启动后台。连接线上 Service 时不提供本地数据库操作。 本地运行需要普通文件 source/.env.standalone，ZIP 导入会排除环境文件。可以手动检查服务状态。Web 停止或异常退出时会同时停止关联的本地 Admin，重启 Web 时保留 Admin。

自动部署时先准备 WebUnit 源码并登录 Wrangler。在工程面板保存 Cloudflare 账户 ID 和网站域名（`cloudflare.accountId`、`cloudflare.domain`，不填 `workers`），检查并发布全部 Worker。使用已激活区域的空闲域名。插件创建或复用同名 D1、KV、R2 和队列，在临时目录生成绑定，运行 WebUnit 数据库迁移和种子脚本，配置 Worker 路由。SSG 还会准备 Pages 和代理 DNS 记录，已安装的网站选择「发布全部 Worker + Pages」，授权后自动读取已发布的 CMS 快照与工程主题，构建 SSG，复核变更并发布至托管 Pages 的 main 分支。同域 API 使用 Service 路由。连接网站前，发布全部 Worker 时检查并确认检测到的单站 SQLite 内容和公开媒体。连接后部署跳过本地 CMS 数据，需要提交时手动选择导入或模型同步。首次部署时在工程中填写网站名称、语言、货币和管理员信息。Studio 使用已检查的域名，将密码一次性提交给 WebUnit，不保存密码。已安装网站自动跳过建站。重启后在同一台电脑打开工程，选择「继续上次部署」，检查输入后继续。输入变化后需重新检查。后续一键部署分别比较 Worker 源码、数据库迁移脚本、公开 CMS 数据和 Pages 输入。共享代码变化可能影响两个 Worker。无变化的组件跳过发布或迁移。更新已跟踪的 Worker 或 Pages 生产版本前会核对线上版本，冲突时请在 Cloudflare 核实。自动迁移仅在对应线上记录仍与上次导入的校验值一致时更新页面、翻译、SEO 和公开自定义数据。公开模型条目按顶层字段合并，D1 保存上次共同值的哈希。列表或对象按一个字段处理。仅本地修改时更新网站，仅线上修改时在同步或自动迁移期间回写本地 SQLite。选择「同步 CMS 模型和条目」可单独同步，无需发布。Studio 按逻辑名称匹配公开模型，先双向补齐模型和公开字段，再同步条目。D1 保存共同定义的哈希。遇到结构冲突、不兼容的定义或删除操作时，点击「对比定义」，选择保留本地或线上定义、恢复缺失定义或确认移除。有数据的字段和非空模型受保护。变更类型时，选择要保留的定义并点击「预览转换」，核对目标数据库和逐条转换结果。无法直接转换的值需填写 JSON 替代值，然后点击「备份并转换」。原字段定义和原值保存在被修改数据库的 `studio_cms_field_backups` 和 `studio_cms_field_values` 表中。该数据库内的写入失败时一起回滚。任一端发生变化后需重新预览。打开「字段迁移备份」，选择数据库并预览恢复结果。对比当前定义和原定义，逐项选择保留当前值或使用备份值。定义变化需单独确认。恢复前自动备份，保留新增条目，不重建已删除条目。旧备份缺少迁移结果时，差异值需手动确认。恢复本地数据不会自动发布。引用关系和不支持的存储结构需要单独迁移。移除定义会保留物理列和表。恢复定义后再次同步可补回缺失的内容。两端匹配的公开模型会双向复制新增条目，保留原 ID 和共有公开字段的默认语言值。同一字段修改不一致或缺少基准且值不同时，保留两端各自的值，其余字段继续同步。工程按模型、条目 ID 和字段列出前 50 个冲突。点击「对比字段」并确认运行源码后，可选择保留本地、保留线上或手动合并，结果应用到两端。非文本值使用 JSON。期间值有变动时需要重新对比。删除仅自动应用到有同步基准且未修改的另一端副本。发生删除冲突或无法验证原条目时，选择「对比条目」，再恢复两端条目或确认删除。关联页面、子条目、其他内容的引用和未同步字段值可能阻止删除。插件在本机记录进度，回执丢失时核对 Worker 部署标记和 D1 迁移记录。待发布的 Pages 需重新授权访问 CMS。临时 SSG 产物按需重建。上传中断后会核对生产部署记录，仍在发布时请等待确认再重试。迁移可单独重试。「连接已部署网站 + Pages」只重试连接与静态发布，不重复迁移或部署 Worker。迁移包含公开模块页面（含草稿）、多语言、SEO、公开自定义数据及公开模型条目。自动补齐缺失模块、兼容字段和数据列，保留线上独有字段，并按模型和 ID 匹配条目，跳过其他页面已占用的路径。结构不兼容或其他数据冲突会中止数据库批次。默认文件存储 `source/apps/service/runtime/files/objects` 中就绪的公开 CMS 媒体会按条件创建到 R2，读回验证后才写入 D1。数据库失败时已验证对象可留待重试。账户、密钥和私有文件不在迁移范围。

版本 3 工程在 `cloudflare` 下设置 `accountId`、HTTPS 网站地址 `origin`、CMS 站点 ID `siteId` 和 `workers`。各项填写 Worker 名称，SSR 用 `web` 合并部署 Web 和 Service，SSG 用 `service` 单独部署接口，`admin` 可独立选配。先准备源码、资源绑定、私有配置并在本机登录 Wrangler。检查并发布后授权访问 CMS，验证成功才切换线上网站。完成安装或取消授权后可单独连接，无需重复发布。静态 Web 在连接后通过主题面板单独发布到 Pages。

以下手动配置示例发布 SSR 和 Admin。Worker 名称须分别与 `source/wrangler.local.jsonc` 中的 `env.cloudflare.name` 和 `source/apps/admin/wrangler.jsonc` 一致。静态站改为 `"render":"ssg"`，用 `"service":"north-api"` 替换 `web` 项，对应 `source/wrangler.service.local.jsonc`。域名、数据库和密钥须事先配置。发布不会迁移本地 SQLite、上传本地主题或初始化线上数据库。

```json
{
  "version": 3,
  "name": "North",
  "render": "ssr",
  "theme": "linen",
  "cloudflare": {
    "accountId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "origin": "https://north.example",
    "siteId": "11111111-2222-4333-8444-555555555555",
    "workers": { "web": "north-web", "admin": "north-admin" }
  }
}
```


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

将图片或字体放在主题的 assets/ 下，例如 assets/fonts/body.woff2 对应 /assets/fonts/body.woff2。public/ 下的资源从站点根目录访问。两者不要使用相同输出路径。支持 PNG、JPEG、WebP、AVIF、GIF、ICO、BMP、WOFF、WOFF2、TTF、OTF、EOT、MP4、WebM、MP3、WAV、OGG、PDF。资源保留相对路径供模板和 CSS 引用。同步只读取所选主题，不会回写线上文件。

在可写的 .sitenera 工程连接 Service 后，打开「主题开发与发布」工作区。选择本地主题或线上主题，填写可信的 WebUnit 目录和公共 Service 地址。核对输入后可在工程内预览 SSR、构建 SSG 并保存 ZIP，或选择「构建并部署」。首次使用需在本机登录 Wrangler。核实账号、Pages 项目和分支后确认。切换站点或主题时需重新核对。面板使用独立原生进程，无需开启 Codex 共享。

1. WebUnit 目录指向已安装依赖的工作区根目录，包含 packages/theme-runtime、apps/sitenera/sdk 和 node_modules。公共 Service 地址需为独立 HTTPS 来源，并为该站点配置主机映射。预览和构建会以当前 OS 用户身份执行代码，请审查主题、运行时及依赖。原生进程没有操作系统沙盒。
2. 「核对输入」显示站点域名、页面和源码数量，以及 CMS、SSR 和 SSG 摘要。「启动 SSR 预览」在工程内打开本机 Astro 页面。线上源码或已发布页面变化后，预览自动刷新。关闭工程会停止预览。失联约一分钟后回收临时任务。
3. 「构建 SSG」生成临时站点。「保存 ZIP 到工程」把不超过 64 MiB 的构建结果压缩到新的 site-*.zip，包含 _worker.js。临时产物在会话关闭时清理。
4. 选择已有的 Pages Direct Upload 项目。先在 WebUnit 目录运行 `./node_modules/.bin/wrangler login`。面板使用该用户的 Wrangler 登录态。只保存 WebUnit 路径、主题及非敏感目标设置，不在面板输入密钥。核对生产分支，生产发布会对外生效。
5. 未构建时「构建并部署」在确认后完成构建、重新读取输入、校验产物和上传。已有产物时可直接部署。返回地址表示 Wrangler 已提交发布。状态未知时先核查 Pages，避免重复操作。

## Codex 与命令行


在已连接的工程点击「复制主题开发指令」。选择线上主题后可复制该主题或当前源码文件的 URI。以下路径相对于复制地址中的 `.sitenera` 工程根 URI。通过 Studio CLI 或 MCP 逐级列出、读取及按版本写入完整文本。

- `themes/linen/manifest.ts` 对应工程内已有的本地主题文件。
- `remote-themes/THEME_ID/manifest.ts` 对应 Service 原生主题。写入仅保存可编辑草稿。线上启用的只读主题应先在 Service 中复制为可编辑主题。
- `snapshot.json` 是只读的线上已发布页面快照。构建先校验逐页摘要和站点版本，再为 WebUnit 构建器生成整份内容摘要。不会把 CMS 私有数据目录复制到站点。

使用 Node 24 和已安装依赖的可信 WebUnit 工作区。源码开发时将下列命令的 `studio-sitenera` 换成 `node /绝对路径/studio/tools/sitenera/pipeline.mjs`。在连接 Studio 的目录运行，必要时每条命令加 `--port` 指定实例。ROOT 是工程根 URI。SOURCE 为 themes 或 remote-themes，THEME 为对应的目录名或线上主题 ID。WEBUNIT 是工作区路径。API 是该站点独立的 HTTPS 公共 Service 来源，必须能按主机识别该站点并接受站点来源的请求。OUT 必须是新目录。

先检查源码、WebUnit 及其依赖。review 只列出输入并给出 preview 和 build 两个不同摘要。明确批准后分别作为 PREVIEW、BUILD 使用。主题会以当前用户身份在独立进程执行，没有操作系统沙盒。预览在 127.0.0.1 上动态选择空闲端口，Astro 就绪后输出访问地址。可用 --listen 指定端口。主题和已发布的 CMS 数据变化后自动刷新。按 Ctrl+C 停止。切换站点或已发布主题需重启预览。构建后检查 HTML 和 _worker.js，再用返回的 artifact 设置 ARTIFACT。

```sh
studio-sitenera review "$ROOT" "$THEME" --source "$SOURCE" --webunit "$WEBUNIT" --service "$API"
studio-sitenera preview "$ROOT" "$THEME" --source "$SOURCE" --webunit "$WEBUNIT" --service "$API" --approve "$PREVIEW"
studio-sitenera build "$ROOT" "$THEME" --source "$SOURCE" --webunit "$WEBUNIT" --service "$API" --approve "$BUILD" --output "$OUT"
studio-sitenera deploy "$ROOT" "$THEME" --source "$SOURCE" --webunit "$WEBUNIT" --service "$API" --output "$OUT" --artifact "$ARTIFACT" --account "$ACCOUNT" --project "$PROJECT" --branch "$BRANCH" --confirm "$ACCOUNT/$PROJECT/$BRANCH"
```

部署使用已有 Cloudflare Pages Direct Upload 项目。仅在部署进程的环境中提供 CLOUDFLARE_API_TOKEN。核对账号、项目和分支，生产分支会直接上线。部署前重新核对源码、线上快照和产物摘要。超时或结果未知时先检查 Cloudflare。生成的 Worker 将 /_/public/ 表单、统计等请求转发给固定 Service，其余请求交给静态资源。预览不代理线上提交。

当前仅支持单独立域名、无别名的 Pages 构建。每次 Service JSON 响应上限 512 KiB，隔离进程单次请求限时约 3 秒，超出限制请勿发布。
