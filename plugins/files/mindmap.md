# Mind maps

Choose **Workspace → New file → Mind map**. The Files plugin creates a `files:mindmap` project with the project name as its root topic. The interface follows your language preference. Topic text stays unchanged.

## Navigate and edit

- Start in preview. Use the pencil to edit and the eye to return to preview. Read-only workspaces support navigation only.
- Drag blank space to pan. Scroll or pinch to zoom around the pointer (50–200%). Shift-scroll pans vertically. Click the percentage to reset zoom or use Center to recenter.
- Click a branch arrow to collapse or expand it. Branches reopen expanded. Style settings offer Bézier, rounded or straight lines and right, left or two-sided layouts. The workspace stores these preferences separately.
- Double-click a topic to rename it. Enter or clicking outside commits the change. Escape cancels it. Use the lower plus to add a sibling, the side plus to add a child and the trash button to delete a branch. The root only accepts children.
- Drag a branch onto another topic to reparent it, or to its upper or lower edge to reorder it. The green line marks the insertion point. Cycles and moves beyond the depth limit are rejected.
- Use Cmd/Ctrl+Z to undo and Cmd/Ctrl+Shift+Z or Ctrl+Y to redo. Input fields retain text shortcuts. Wait for autosave before closing. Refresh reloads the file and clears history. On conflict, copy your draft before reopening.

## Storage and exchange

Each `.mindmap` directory contains a `map.json` tree with a string `title` and an array of `children` per topic. The limit is 500 topics and 32 levels below the root. Invalid trees cannot be edited.

In **Settings → General → Type mappings**, the Files plugin provides these viewers.

| Resource | Viewer ID | Behavior |
| --- | --- | --- |
| `.mindmap` directory with map.json | `mindmap` | Preview and edit |
| `.xmind`, `.mm`, `.opml` | `mindmap.exchange` | Preview and convert a copy |
| `.md`, `.markdown` | `mindmap.markdown` | Optional alternative to Markdown |

XMind JSON and legacy XML, FreeMind and OPML open directly. Multiple sheets or roots share a new root. Convert a copy to edit without changing the original. Export creates a new XMind JSON, FreeMind or OPML file alongside the project. Existing files are never overwritten. Markdown uses headings and nested lists. The service also supports Markdown conversion.

Exchange preserves topic text, order and hierarchy. Styles, links, attachments and notes are omitted. Text and individual content entries are limited to 4 MiB, XMind packages to 32 MiB and converted JSON to 1 MiB. Encrypted packages and XML with DTDs are unsupported.
