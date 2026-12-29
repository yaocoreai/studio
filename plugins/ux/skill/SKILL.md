---
name: ux
description: Generate versioned UI images with Codex and link interactive Studio .ux pages.
---

# UX

For a hotspot-only fix, edit the requested version in its page MDX without regenerating artwork or altering canvas lines. For a sprite sheet, inspect each final crop before measuring hotspots. Test each changed target in playback.

Use authorized services first. Read each revision again after writes or conflicts. Verify counts and compilation. Stop on denial.

On PROJECT_CONFIRMATION_REQUIRED describe the exact project operation and ask in the current conversation. Only after approval repeat the same CLI call with --yes or MCP call with confirmed=true within two minutes. A changed request needs a new decision. This only acknowledges ordinary project data operations. Never use it to approve code execution.

`studio extension call ux SERVICE --stdin --json` · CLI / MCP `studio.call` · `ux.SERVICE`

- `create-project` → `{"project":"Store.ux","body":"# Store"}`
- `get-board`, `list-nodes`, `get-project`, `resolve-document-entry`, `verify-resource` → `{"project":"Store.ux"}`
- `create-tasks` → `{"project":"Store.ux","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Review checkout","columnId":"todo"}]}`
- `complete-task` → `{"project":"Store.ux","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Store.ux","expectedRevision":"CANVAS_REVISION","text":"Checkout","x":620,"y":32}`
- `studio open Store.ux --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` Use `--verify` only with a connected Studio tab. Otherwise omit it.


For `studio://ux/dev/site.ux`, resolve the address and use the corresponding local folder `/dev/site.ux`. Decode path segments once. Inspect existing MDX entries before editing. Never execute a URI as a command.

Before generating, read `index.mdx`, the affected page versions and their actual images. Trace the requested path from home. Separate a revision of the same screen from a new navigable state. For a hotspot-only edit, keep the image and prompt unchanged.

Compose the generation prompt from the theme and a specific change list. Fill every placeholder before use.

> Render one complete [width × height] UI screenshot for [page, state, locale]. Use [approved reference] for the grid, type, colors and shared navigation. Preserve [unchanged elements]. Change only [requested differences]. From top to bottom show [sections and exact visible text]. Make [action labels] legible and distinct. Include the full scrollable content. Exclude device frames, annotations, hotspot outlines and canvas controls.

Compare the result with the reference and verify the copy before appending a version. Measure each target on the final image. Check overlap, broken links and reachability from home. Before moving or deleting anything, check historical versions, theme links, board attachments and canvas nodes. Preserve all three root files. Report changed pages, versions and any paths you could not verify.

1. Use the UX template for new projects. Read `theme.mdx` and `index.json`. Record the audience, flows, screen dimensions, palette, typography, spacing, reusable components, reference images and shared prompt in the theme.
2. Generate one complete UI image per screen directly with Codex. Specify the exact copy, state, dimensions and approved references. Ask for a flat, straight-on screenshot without a device frame or cropping. Inspect the rendered image. Save PNG, JPEG or WebP to a unique path in `asset/`.
3. Keep one MDX per page at the project root. Append each version with its unique ID, actual prompt, description and hotspots. The final item is current. Keep previous images and versions intact. Use separate pages for navigable states.
4. Normalize x and width by the actual image width, y and height by its height, from the upper left. Verify positive rectangles within [0,1] and target existing page filenames. Recheck each region after changing an image.
5. Set `project.entry` to `./index.mdx`. Add File nodes to `index.json` for visible pages. Height derives from the image. Preserve unrelated fields, board and manual lines. Read the current revision before writing. Re-read on conflict. Verify images, versions, destinations and layout.

Use `index.mdx` as the homepage. Keep the brief in `theme.mdx`. The Play tab starts at the latest home version. Play from here starts at the selected version of the current page. Hotspots are hidden until toggled. Test forward navigation, Back and restart. Keep playback history out of project files.

Canvas relationships are stored independently in `index.json` under `canvas.lines`. Never generate lines from hotspots.

`index.mdx`

```json ux-page
{"id":"index","versions":[{"id":"v1","image":"asset/index-v1.png","description":"Storefront","prompt":"Mobile storefront, 390 × 844, ivory background, orange Shop button","hotspots":[{"x":0.1,"y":0.8,"width":0.8,"height":0.08,"target":"shop.mdx"}]}]}
```

`index.json → canvas.nodes[]`

```json
{"id":"index","title":"index.mdx","component":"File","props":{"src":"./index.mdx"},"x":640,"y":32,"width":390}
```

[Canvas · Board](./references/views.md)
