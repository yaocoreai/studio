# Studio 的 Sitenera 插件设计

[Studio 架构](../../../../docs/architecture.mx/zh-CN.md)

[官方插件](../../README-zh.md)已接入线上 CMS 资源读写。工程内已实现主题预览、SSG 构建、ZIP 保存和单域名 Pages 发布。下文的多域名目标为规划，当前用法以插件说明为准。以 WebUnit 当前工作区的 SDK 和 Theme Runtime 为基线。目标是让编辑、主题开发者和发布人员打开同一个站点工程，各自完成工作。

## 工程与数据归属

一个连接工程绑定一个 Service 来源和一个 siteId。线上内容、SEO、多语言、模板配置和访客业务归 Service。本地主题源码归开发者，静态页面是可替换的构建结果。一个站点可同时保留 SSR 和 SSG 能力，每个生产域名只指定一个默认页面来源。不要为 SSG 复制一套可编辑的 CMS 数据。

```text
North.sitenera/
  project.json
  delivery.json          可选，插件自有的发布计划
  themes/
    linen/               本地主题工作副本
      manifest.ts
      settings.json
```

沿用 SDK v2 的 project.json。只管理线上内容时，工程只需此文件。

```json
{"version":2,"mode":"service","url":"https://cms.example.com","siteId":"north"}
```

建议的 delivery.json 如下。它由插件独立读取，不能直接传给 SDK 的配置保存接口。缺少时仍可管理网站。

```json
{
  "version": 1,
  "theme": {"directory":"linen","serviceThemeId":"theme-17"},
  "targets": [
    {"host":"www.example.com","renderer":"ssg","provider":"cloudflare-pages","accountId":"example","project":"north","mode":"direct","previewBranch":"review","productionBranch":"main","api":"same-origin"},
    {"host":"live.example.com","renderer":"ssr","origin":"https://live.example.com"}
  ]
}
```

仅允许工程内合法主题名和已验证的主机。对照站点域名清单核验 SSR 与 SSG 的路由归属，显式处理未选域名。切换目标不能改 DNS。凭据、票据、访客消息、构建缓存和临时快照不进入工程。纯离线站继续用 SDK 的 static 模式，单独走 buildProject。不要把 service 工程改写成 static。

## Studio 界面

- 作为独立插件交付。通过 project.types 匹配含 project.json 的 .sitenera 目录，使用 package 呈现，按文件排序。resource.views 打开工程。使用 tree、treeFolders 和 treeLeaves 的工程路由以及 list 资源操作。无需修改 Core 或默认预设。
- Explorer 左树展示概览、页面与内容、媒体、主题、运营、发布和设置。远程节点使用绑定工程的 studio://sitenera 地址，稳定 ID 逐段编码。切换节点复用工程标签页。源码叶子用真实 studio://file 地址交给 Files，避免两套编辑器。展开目录不启动构建、不读访客正文、不要求全部授权。
- 概览一行展示站点、域名、CMS 版本、本地主题变更、当前生产版本和待构建状态。首次进入先核对来源和站点，再通过 Privacy 授权。未连接时保留本地源码浏览和重新连接入口。
- 内容页按模块、语言、状态筛选。选中条目后，字段、区块、SEO 分页编辑。右侧可切换线上页面和本地模拟。窄屏改为编辑与预览切换。提交按钮明确写明“保存到 CMS”“切换线上主题”或“部署静态站”。影响线上 SSR 的保存需提前提示。
- 运营页独立加载表单、客服和统计。只申请对应操作范围，收到运营权限不代表可以修改站点。区别站内转化和 Cloudflare 请求量。联系人和聊天记录不写入目录、搜索索引、日志和 AI 上下文。
- 正式界面使用 @studio/ui、现有 Zinc 主题、共享弹窗和通知。键盘支持树导航、保存和退出预览。切站、关闭、热替换时先处理未保存修改，再取消订阅、请求、临时进程和授权。

## 线上编辑和主题

| 操作 | 依据 | 影响 |
| --- | --- | --- |
| 保存字段、区块或 SEO | 站点、条目、语言、原始 revision | 可能立即影响线上内容，静态 HTML 等待重建 |
| 保存本地源码 | 文件服务和原文件 revision | 只更新工作副本 |
| 同步到线上草稿 | theme.native-source、originalHash、主题版本 | 先显示差异，再逐文件上传并构建草稿 |
| 切换线上主题 | theme.publish，确认来源和主题 ID | 更新 Service 的活动主题，不替换 Pages |
| 部署静态版本 | 已验证产物和预期部署 ID | 只更新目标站点的静态文件 |

通过 @sitenera/sdk/project 和 @sitenera/sdk/service 的公开接口读取站点和能力。根据 editable、授权和运行时能力显示操作。读回写入结果核对所属站点。遇到冲突展示原值、本地修改和最新版本，允许合并重试。请求超时先查询结果。不能将多文件操作描述为原子提交。部分失败时保留逐项状态并阻止发布。

主题入口提供“获取线上主题副本”“打开本地主题”“查看差异”。只有允许下载的主题才能拉取。代码变更须经审核才可执行。线上主题 ID、本地目录名与构建摘要分别记录。校验模块、模板、字段、区块契约和语言。快照只接受已发布主题的数据，未兼容的本地主题需先适配或完成线上主题发布并重新取数。

### 预览的三种来源

1. 线上预览。使用 workspace.preview 获取路径和语言对应的限时地址，供 SSR 草稿核对。仅在受信视图短暂打开，不记录完整 URL。无可用 SSR 入口时禁用。
2. 本地开发。选定已发布页面和语言，冻结公开数据，渲染本地主题。首次可用 buildCmsSnapshot 重建并在回环地址查看。previewTheme 适用于本地工程，不能直接给它一个远程工程。加速方案是在 Runtime 增加基于 CMS 快照的监听入口。数据刷新与源码保存分开，避免每次按键拉取全站。
3. 发布预览。仅展示实际待部署的构建结果。预览草稿、未保存字段和临时票据均不进入发布。默认禁止真实表单写入和生产统计。需要交互验收时绑定专用测试站点，并按其主机验证路由。

## 生成并发布

```mermaid
flowchart LR
  C[已发布 CMS] --> S[只读内容快照]
  T[已审核主题] --> B[本地 Astro 构建]
  S --> B
  B --> V[按域名校验和预览]
  V --> P[Cloudflare Pages]
  U[访客] -->|页面与静态资源| P
  U -->|同域业务请求| W[API 路由]
  W --> A[Sitenera Service]
  A --> D[(数据与业务)]
```

1. **预检**。检查站点、活动主题、首页、域名、权限和已保存的输入。核对目标账号、项目、分支、发布模式和当前部署 ID。冻结站点与目标，保护同一目标的并发操作。
2. **取数**。ServiceClient.readStaticSnapshot() 获取已发布的全站数据。记录不透明版本、主域、独立域及别名。快照双读提供一致性检查，不能锁住 CMS。拒绝跨站页面、预览票据和不完整首页。
3. **构建**。通过 Studio 文件服务导出过滤后的主题。受信原生进程在独立临时目录中准备 cms.json 和 themes/<name>，调用 buildCmsSnapshot(directory, name)。构建进程不接收发布凭据。以快照版本、主题内容摘要、运行时版本和目标配置确定输入，用输出文件清单校验发布物。失败保留上一版。
4. **拆分**。主域取 dist 根，排除 _sites 和 sitenera-domains.json。其他独立域分别取 dist/_sites/<host>。逐域核对首页、语言路径、静态资源、sitemap、robots 和重定向，避免把别的站点目录公开。媒体默认保留线上交付 URL，另查可访问性。别名按清单单独配置。
5. **预览与批准**。优先本地查看。预览分支也是对外上传，需要确认。展示域名、页面增删、数据版本、主题差异、API 路由及目标分支。上线前重新比较 CMS 版本、主题摘要、工程配置和当前部署 ID。输入变动就停止并重建，远端已变化则先核对。
6. **部署**。首版选择一个域名和一个 Direct Upload 目标。由授权的发布适配器上传已验收的同一份静态文件。Git 接入作为另一种策略，推送静态产物并核对部署提交，禁止远端重新取数。保留部署 ID 后轮询，未知结果先对账，禁止自动重复提交。多域分别记录成功、失败和可回退版本。
7. **验收**。检查部署状态、正式域名、版本标记、代表性页面及 API 返回类型。用明确授权的测试数据验证表单和统计。发布期间若 CMS 又变更，标记待更新。回滚仅复用同站点同目标的已核验静态产物，CMS、媒体和访客数据保持最新。

### API 分流

公开主机上的页面和资源走 Pages。为 /_/* 单独配置同域路由到独立 Service Worker 或受控的 Service 网关。按功能仅开放访客需要的路径，管理接口走单独的受信来源。不得把管理凭据交给网页。路由保留请求方法、查询、正文、必要会话和站点身份，拒绝未绑定 Host，业务接口禁止回落到 HTML 或被静态缓存。

- 表单使用 /_/public/survey/submit，连同实际需要的挑战、同意和访客会话接口一起验证。
- 统计使用 /_/public/analytics/collect，遵守站点启用与同意设置。预览流量不得计入生产。
- 静态页面不必等待 Service 才能打开。服务中断时明确告知提交未确认，保留用户输入，不伪造成功。

## 接入缺口与验收顺序

| 阶段 | 已有基础 | 要补的实现与验收 |
| --- | --- | --- |
| 1 连接和编辑 | SDK v2 的 service、Studio 工程树、Privacy | 对接凭据代理和 SDK 请求。验证错误站点、撤销、只读、冲突、重连及两个窗口 |
| 2 主题工作副本 | Files、主题源操作、运行时 | 做拉取差异、审核、临时构建与关闭清理。验证修改预览不改变生产，源码变动使旧审核失效 |
| 3 CMS 构建 | readStaticSnapshot、buildCmsSnapshot | 连接两个入口。验证跨语言、跨域、超限、已变更输入和无票据产物 |
| 4 单域上线 | SDK 内部 Pages 客户端、发布历史思路 | 提供可公开调用的产物发布接口，独立授权并测试预览、分支错误、中断对账、部署和回滚 |
| 5 多域与运营 | 域名清单、表单、客服、分析 API | 验证别名、部分失败、独立授权和访客信息隔离 |

当前 service 工作区声明 build 为 false。SDK 的 Pages 客户端走本地连接路径，未单独公开给 service 工程。建议 WebUnit 导出一个接收已验证产物的发布方法，复用目标校验和部署查询。不要跨包导入内部模块。Studio 的编译和发布各自需要可信执行路径，禁止项目自行提供命令或批准自身。原生信任、Service 访问和 Cloudflare 写入分别确认。缺少原生能力时仍可通过已授权的远程通道管理内容。

Studio 当前 Bearer JSON 通道限制响应 512 KiB、请求 15 秒。现有 SDK 还要求 Agent Key。建议 SDK 支持受信请求代理，在凭据持有端注入认证。大站点增加按版本分页或分块的快照导出，限定站点、校验序号和最终摘要，过期丢弃重取。不能仅拼接多次独立页面查询。二进制主题下载和带凭据的部署也需专用适配，不能走普通 JSON 通道。

### 代码核对入口

- Studio 的 [工程树契约](../../../../docs/runtime.mx/zh-CN.mdx)、[Privacy 响应限制](../../../privacy/server/bearer.mjs) 和 [托管树](../../../explorer/src/hosted-tree.tsx)。
- WebUnit 仓库内的 apps/sitenera/sdk/configuration.mjs、workspace-service.mjs、service.mjs、pages.mjs，packages/theme-runtime/index.mjs 和 docs/theme-static.ai/index.mdx。
- 恢复副本仅用于核对旧版思路，不作为依赖。上述验收为计划，未操作真实站点。
