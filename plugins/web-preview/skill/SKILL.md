---
name: web-preview
description: Preview project modules
---

# Preview project modules

Run `stu .` first. Use `stu proxy list` in the same directory. Start project services separately with `npm run dev`. Preview uses project dependencies and never installs them.

`stu preview resolve index.html --json`

### Developing and testing providers

Use approved workers for ordinary services and user-approved host packages or reviewed builds for in-process modules. Use `RouteContext` from `@studio/sdk/server`. In `host.bind(ctx)`, call `ctx.origin(id)` then `mount(path, handler)`. A trailing slash matches a directory and the longest prefix wins. Handlers receive the request, response and optional upgrade bytes. Call `dispose()` on the origin and clear timers in `host.close()`. Register CLI verbs with `server.namespace`, `server.cli` and `host.manage(action, args)`.

Declare consumption of `web.transform` v1 before calling `ctx.contract('web.transform')`. The pure pipeline preserves `path` and `source` and may add `code` and `css`. Pass unrelated extensions through unchanged. Inspect active implementations with `stu contract providers service.resolve` and `stu contract providers web.preview`. Raw HTTP streams use the trusted server hook `service.forward`.

Use `studio.config` for project settings. Targets must use unprivileged loopback ports. Set `paths` on a standalone proxy for additional upstreams with directory prefixes stripped. For discovery, point `descriptor` at a secret-free project-relative `*.endpoint.json` containing port, instance and an optional websocket port. The proxy checks instance through `probe` before forwarding. Use `socket` for the path to that WebSocket port. Limit preview access with `mounts`. Omitting it allows all paths. Authorize only trusted projects.

Use ctx.provide(name, binding, version) for trusted transport hooks. Bind web.publish and web.enabled to web.preview, and service.forward to service.resolve. A missing selected owner never falls back. JS, MJS and TS entries can export mount(root). Custom file types can use web.transform and export the same function for stu preview open.
