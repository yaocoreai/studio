---
name: web-preview
description: 预览项目组件
---

# 网页预览

用 `stu .` 打开目录，在同目录运行 `stu proxy list`。用 `npm run dev` 单独启动服务。预览优先使用项目依赖，不自动安装。

`stu preview resolve index.html --json`

### 插件开发与验收

npm 服务端插件通过授权后在独立进程运行。进程内模块可来自可信发行版或用户授权的 host 包。使用 `@studio/sdk/server` 的 `RouteContext`。在 `host.bind(ctx)` 内调用 `ctx.origin(id)`，用 `mount(path, handler)` 登记精确路径或以斜杠结尾的目录前缀。最长前缀优先。handler 接收请求、响应和可选的 Upgrade 数据。卸载时用 `dispose()` 释放来源，在 `host.close()` 清理定时器。CLI 通过 `server.namespace`、`server.cli` 和 `host.manage(action, args)` 注册。

声明消费 `web.transform` v1 后使用 `ctx.contract('web.transform')`。纯转换管线保持 `path` 和 `source`，按需返回 `code` 与 `css`。只处理已匹配扩展名，其他输入原样传递。可通过 `stu contract providers service.resolve` 和 `stu contract providers web.preview` 检查已启用实现。原始 HTTP 流仅在可信服务端通过 `service.forward` 传递。

项目配置使用 `studio.config`。代理目标限本机非特权端口。可用 `paths` 为独立代理加子路径转发，目录前缀会被剥离。动态端点用 `descriptor` 指向项目内不含密钥的 `*.endpoint.json`，包含 port、instance 和可选 websocket 端口。每次转发前通过 `probe` 核对实例。用 `socket` 指定转发到该 WebSocket 端口的路径。预览只挂载 `mounts` 中的路径，省略时包含全部路径。请只授权可信项目。

可信传输接口使用 ctx.provide(name, binding, version)。web.publish 和 web.enabled 跟随 web.preview，service.forward 跟随 service.resolve。选中实现缺失时不会回退。JS、MJS、TS 入口可导出 mount(root)。自定义格式可用 web.transform 导出同名函数，通过 stu preview open 打开。
