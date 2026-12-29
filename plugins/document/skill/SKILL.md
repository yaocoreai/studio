---
name: document
description: Create and edit Studio .ax projects, canvases and boards.
---

# Interactive documents

For prose edits, resolve the entry with `resolve-document-entry` and edit only the requested MDX. For layout or tasks, read `list-nodes` or `get-board` first. Skip unchanged items and preserve unrelated IDs.

Use authorized services first. Read each revision again after writes or conflicts. Verify counts and compilation. Stop on denial.

On PROJECT_CONFIRMATION_REQUIRED describe the exact project operation and ask in the current conversation. Only after approval repeat the same CLI call with --yes or MCP call with confirmed=true within two minutes. A changed request needs a new decision. This only acknowledges ordinary project data operations. Never use it to approve code execution.

`studio extension call document SERVICE --stdin --json` · CLI / MCP `studio.call` · `document.SERVICE`

- `create-project` → `{"project":"Battle.ax","body":"# Battle"}`
- `get-board`, `list-nodes`, `get-project`, `resolve-document-entry`, `verify-resource` → `{"project":"Battle.ax"}`
- `create-tasks` → `{"project":"Battle.ax","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Balance","columnId":"todo"}]}`
- `complete-task` → `{"project":"Battle.ax","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Battle.ax","expectedRevision":"CANVAS_REVISION","text":"Armor","x":620,"y":32}`
- `studio open Battle.ax --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` Use `--verify` only with a connected Studio tab. Otherwise omit it.


For `studio://document/dev/site.ax`, resolve the address and use the corresponding local folder `/dev/site.ax`. Decode path segments once. Inspect existing MDX entries before editing. Never execute a URI as a command.

1. Confirm the explorer and the target `.ax` folder. For existing projects, read `index.json` and follow `project.entry` to the document. Preserve custom entry points, unknown fields and asset paths. Leave the canvas and board intact when editing only the document.
2. For a new project, use the document plugin’s template when possible. Otherwise choose an unused folder name such as `Proposal.ax`, generate a unique ID, and create `index.json` and `index.mdx`. Replace the placeholder ID in this example. Keep the stored status value as shown for the default To do state.

```json
{"version":1,"project":{"id":"<unique-id>","title":"Proposal","description":"Project proposal","type":"document","entry":"./index.mdx","status":"todo","cover":"","views":["canvas","board"]},"canvas":{"nodes":[{"id":"entry","component":"Program","title":"Proposal","props":{},"x":32,"y":32,"width":520,"height":320}],"lines":[]},"board":{"columns":[{"id":"todo","name":"todo","color":"#717f96","done":false},{"id":"in-progress","name":"in-progress","color":"#315dda","done":false},{"id":"done","name":"done","color":"#278059","done":true}],"cards":[]}}
```

3. Write the heading, summary and body in `index.mdx`. Follow [Canvas and board](./references/views.md) to complete the views. Keep asset references within the project and exclude external scripts.
4. Check the source revision before saving. Merge concurrent changes first. Use the host file service for protected content, preserve redacted references and stop if you cannot read safely. Validate the JSON, entry point and assets. Open the project in a temporary explorer, check the entry document, canvas and board and report anything you could not verify.

Store project status only in `index.json` as `project.status`. Creation, settings and cards use this value. Each task has its own `column` in the fixed three-column board. Moving a task leaves project status unchanged.

`todo` · `in-progress` · `done`

A fixed column ID takes precedence over its label and completion flag. If a stored project status is unrecognized, cards and SDK reads show the default without changing the file. Choose a valid status in Project settings before saving.

## Multilingual documents

The Interactive Documents plugin uses index.mdx as the English default. Add index-zh.mdx or index-zh-CN.mdx beside it. Settings → Extensions → Documents → Project settings → Follow interface language defaults to on. Try the full locale, language, then base. Turning it off selects the base. A valid plugin entry overrides index.json project.entry. For docs/home.mdx use docs/home-en.mdx. Only MDX is matched. Supply translations yourself. Edit the displayed file and respect explicitly opened paths. Versions share canvas, board and assets and travel together in exports. Never write the match back to the manifest.

Turn off language matching to use the base entry. The canvas waits for pending edits to save before switching. Open the original and translations side by side from project files or links. Each window reads and saves its own path under the usual permissions, even if the automatic entry fails. Use a Program node without src for the automatic entry. Keep the base file even when translations exist. Avoid both index-zh-CN.mdx and index-zh_CN.mdx. Ambiguous language variants are skipped.
