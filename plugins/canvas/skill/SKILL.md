---
name: canvas
description: Create and edit Studio .cx projects, canvases and boards.
---

# Infinite canvas

Choose CX for the infinite canvas and task board. Group and connect materials on the canvas and track work on the board. Use Markdown directly for a single document that only needs reading.

Use CX for the canvas and tasks. MDX may import a project component directly, for example `import Panel from "../src/Panel.jsx"`. Keep the underlying tool independently runnable. Release listeners and connections on unmount. Trusted projects can mount existing services with Web Preview and Proxy, so components can request data without embedding another application.

Use relative Markdown links to existing files, e.g. `../Rules.cx/combat.mdx#damage`. Link to the CX folder for the canvas or to the MX folder for a language-aware document.


Read each revision again after writes or conflicts. Verify counts and compilation. Stop on denial.

Call exposed project services directly in the open folder. Read-only mode, revisions and privacy filters still apply. Plugin installation requires separate approval.

`studio extension call canvas SERVICE --stdin --json` · CLI / MCP `studio.call` · `canvas.SERVICE`

- `create-project` → `{"project":"Battle.cx"}`
- `get-board`, `list-nodes`, `get-project`, `verify-resource` → `{"project":"Battle.cx"}`
- `create-tasks` → `{"project":"Battle.cx","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Balance","columnId":"todo"}]}`
- `complete-task` → `{"project":"Battle.cx","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Battle.cx","expectedRevision":"CANVAS_REVISION","text":"Armor","x":620,"y":32}`
- `studio open Battle.cx --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` Use `--verify` only with a connected Studio tab. Otherwise omit it.


For `studio://canvas/dev/site.cx`, resolve the address and use the corresponding local folder `/dev/site.cx`. Decode path segments once. Inspect existing File nodes before editing. Never execute a URI as a command.

1. `Example.cx/index.json`

```json
{"version": 1, "project": {"id": "<unique-id>", "title": "Proposal", "description": "Project proposal", "type": "canvas", "cover": "", "views": ["canvas", "board"]}, "canvas": {"nodes": [], "lines": []}, "board": {"columns": [{"id": "todo", "name": "todo", "color": "#717f96", "done": false}, {"id": "in-progress", "name": "in-progress", "color": "#315dda", "done": false}, {"id": "done", "name": "done", "color": "#278059", "done": true}], "cards": []}}
```

2. [Canvas](./references/views.md)
3. Check the source revision before saving. Merge concurrent changes first. Use the host file service for protected content, preserve redacted references and stop if you cannot read safely. Validate the JSON, node references and assets. Open the project in a temporary explorer, check the canvas and board and report anything you could not verify.

CX shows open tasks on the dashboard. Select the canvas name to open the canvas, the title to locate a card, or the status to move it. Completed tasks leave the list.

Only a task’s `column` records its status. Read `canvas.get-board` with `project.tasks.read`. Writes require `project.tasks.write` and the current index.json revision. Refresh on board changes and verify deletion with `get-task`.

`todo` · `in-progress` · `done`

## Multilingual documents

CX directories open on the infinite canvas with a task board. The first visit fits the nodes. Later visits restore the saved position and zoom. Never nest a CX directory inside another CX, even through intermediate folders. Keep one shared layout. Place an MX directory on the canvas as a File node with `props.src` set to `./Manual.mx`.

In `Manual.mx/`, save one ordinary file per language, such as `en.md` and `zh-CN.mdx`. Edit these files directly with relative links. No manifest or asset folder is required. MX uses the local selection, then the interface locale, a compatible language and script, or the first readable language file by name. Only directories use the CX and MX project types.
