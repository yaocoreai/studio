---
name: document
description: Create and edit Studio .ai projects, canvases and boards.
---

# Interactive documents

For `studio://document/dev/site.ai`, resolve the address and use the corresponding local folder `/dev/site.ai`. Decode path segments once. Inspect existing MDX entries before editing. Never execute a URI as a command.

1. Confirm the explorer and the target `.ai` folder. For existing projects, read `studio.json` and follow `entry` to the document. Preserve custom entry points, unknown fields and asset paths. Leave the canvas and board intact when editing only the document.
2. For a new project, use the document plugin’s template when possible. Otherwise choose an unused folder name such as `Proposal.ai`, generate a unique ID, and create `studio.json` and `index.mdx`. Replace the placeholder ID in this example. Keep the stored status value as shown for the default To do state.

```json
{"version":1,"id":"<unique-id>","title":"Proposal","description":"Project proposal","type":"document","entry":"./index.mdx","status":"todo","cover":"","views":["canvas","board"]}
```

3. Write the heading, summary and body in `index.mdx`. Follow [Canvas and board](./references/views.md) to complete the views. Keep asset references within the project and exclude external scripts.
4. Check the source revision before saving. Merge concurrent changes first. Use the host file service for protected content, preserve redacted references and stop if you cannot read safely. Validate the JSON, entry point and assets. Open the project in a temporary explorer, check all three views and report anything you could not verify.

Store project status only in `studio.json` as `status`. Creation, settings and cards use this value. Each task has its own `column` in the fixed three-column board. Moving a task leaves project status unchanged.

`todo` · `in-progress` · `done`

A fixed column ID takes precedence over its label and completion flag. If a stored project status is unrecognized, cards and SDK reads show the default without changing the file. Choose a valid status in Project settings before saving.

## Multilingual documents

The Interactive Documents plugin uses index.mdx as the English default. Add index-zh.mdx or index-zh-CN.mdx beside it. Settings → Extensions → Documents → Project settings → Follow interface language defaults to on. Try the full locale, language, then base. Turning it off selects the base. A valid plugin entry overrides studio.json entry. For docs/home.mdx use docs/home-en.mdx. Only MDX is matched. Supply translations yourself. Edit the displayed file and respect explicitly opened paths. Versions share canvas, board and assets and travel together in exports. Never write the match back to the manifest.

Turn off language matching to use the base entry. The canvas waits for pending edits to save before switching. Open the original and translations side by side from project files or links. Each window reads and saves its own path under the usual permissions, even if the automatic entry fails. Use a Program node without src for the automatic entry. Keep the base file even when translations exist. Avoid both index-zh-CN.mdx and index-zh_CN.mdx. Ambiguous language variants are skipped.
