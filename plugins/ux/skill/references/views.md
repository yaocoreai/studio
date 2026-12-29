# Canvas and board

In Explorer and the AI project tree, use Cmd/Ctrl-click to toggle items, Shift-click for a range and Cmd/Ctrl+Shift-click to add a range. Cmd/Ctrl+A selects eligible rows in expanded branches. Escape clears the group. Right-click the selection for batch actions. Drop on a folder to move, or hold Option/Ctrl to copy. Drops between trees default to copying. Drop files on a canvas to arrange them. Confirm copying external files into the AI project first.

Keep `theme.mdx` as a separate design document. Use a File node with `props.src` set to a root page such as `./index.mdx`. Supply width and omit height. The displayed version sets the aspect ratio. Store hotspot links only in that version.

```json
{"nodes":[{"id":"index","title":"index.mdx","component":"File","props":{"src":"./index.mdx"},"x":32,"y":32,"width":390}],"lines":[]}
```

The following `index.json → board` contains one pending task. Set `cards` to `[]` for an empty board.

```json
{"columns":[{"id":"todo","name":"todo","color":"#717f96","done":false},{"id":"in-progress","name":"in-progress","color":"#315dda","done":false},{"id":"done","name":"done","color":"#278059","done":true}],"cards":[{"id":"task-1","title":"Review proposal","column":"todo","notes":"","files":[]}]}
```

To move a task, set `column` to the destination column’s string ID. Keep the card ID, attachments, notes and extension fields. The three columns are fixed. Moving a card leaves the overall project status unchanged.

Use `index.mdx` as the homepage. Keep the brief in `theme.mdx`. The Play tab starts at the latest home version. Play from here starts at the selected version of the current page. Edit opens the Files source editor in the same canvas window. After saving, Preview returns to the selected image version. Page images and hotspots render directly. Page creation, renaming, file properties and hotspot settings use workbench overlays. Hotspots are hidden until toggled. Canvas relationships come only from `canvas.lines` in `index.json`. Back restores the previous version and scroll position for this session. Drawing an overlapping hotspot shows a warning. The UX tree protects the three root files and checks page versions, theme links, canvas nodes and board attachments before moving or deleting referenced files.
