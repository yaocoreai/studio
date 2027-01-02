---
name: proxy
description: Proxy local services
---

# Proxy local services

Run `stu .` first. Use `stu proxy list` in the same directory. Start project services separately with `npm run dev`. Preview uses project dependencies and never installs them.

`stu proxy add demo http://127.0.0.1:5173`

Declare `service.lease` version 1 in `consumes`. In a write operation with read, write and `system.native.run` grants, call `ctx.services.call({ contract: 'service.lease', version: 1 }, { session, active, routes })`. The selected proxy owns the routes. Use a random UUID per session, an array of active names and an array of { name, path, port, publicHost } entries. The result contains { name, url } entries. Renew with { session, active } and close with { session, active: [], release: true }. The host supplies caller identity. If the provider disappears, discard leased origins. Never forward credentials to a replacement automatically. Leased origins support host-only cookies and authorization. Ordinary CLI proxy routes strip credentials.
