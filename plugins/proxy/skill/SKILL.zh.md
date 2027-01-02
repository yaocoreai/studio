---
name: proxy
description: 代理本机服务
---

# 服务代理

用 `stu .` 打开目录，在同目录运行 `stu proxy list`。用 `npm run dev` 单独启动服务。预览优先使用项目依赖，不自动安装。

`stu proxy add demo http://127.0.0.1:5173`

在 `consumes` 中声明 `service.lease` 第 1 版。具备 read、write 和 `system.native.run` 权限的写操作可以调用 `ctx.services.call({ contract: 'service.lease', version: 1 }, { session, active, routes })`。选定的代理提供方管理租约。session 使用随机 UUID，active 是活动名称数组，routes 是由 { name, path, port, publicHost } 组成的数组。结果为 { name, url } 数组。用 { session, active } 续期，用 { session, active: [], release: true } 释放。宿主提供调用者身份。提供方消失时应丢弃租用的地址，不得自动向替代服务转发凭据。 租用来源支持仅当前主机的 Cookie 和授权头，普通 CLI 代理仍会过滤凭据。
