# Canvas and board

In Explorer and the AI project tree, use Cmd/Ctrl-click to toggle items, Shift-click for a range and Cmd/Ctrl+Shift-click to add a range. Cmd/Ctrl+A selects eligible rows in expanded branches. Escape clears the group. Right-click the selection for batch actions. Drop on a folder to move, or hold Option/Ctrl to copy. Drops between trees default to copying. Drop files on a canvas to arrange them. Confirm copying external files into the AI project first.

Use a Program node in `index.json → canvas` to display the entry document. When adjusting the layout, change only the target node’s position and size. Preserve IDs, components and props. Check for unique node IDs, positive dimensions, scrolling and overlap on narrow screens.

```json
{"nodes":[{"id":"entry","title":"Proposal","component":"Program","props":{},"x":32,"y":32,"width":520,"height":320}],"lines":[]}
```

The following `index.json → board` contains one pending task. Set `cards` to `[]` for an empty board.

```json
{"columns":[{"id":"todo","name":"todo","color":"#717f96","done":false},{"id":"in-progress","name":"in-progress","color":"#315dda","done":false},{"id":"done","name":"done","color":"#278059","done":true}],"cards":[{"id":"task-1","title":"Review proposal","column":"todo","notes":"","files":[]}]}
```

To move a task, set `column` to the destination column’s string ID. Keep the card ID, attachments, notes and extension fields. The three columns are fixed. Moving a card leaves the overall project status unchanged.
