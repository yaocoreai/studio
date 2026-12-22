# Canvas and board

Use a Program node in `canvas.json` to display the entry document. When adjusting the layout, change only the target node’s position and size. Preserve IDs, components and props. Check for unique node IDs, positive dimensions, scrolling and overlap on narrow screens.

```json
{"version":1,"nodes":[{"id":"entry","title":"Proposal","component":"Program","props":{},"x":32,"y":32,"width":520,"height":320}]}
```

The following `.studio-board.json` contains one pending task. Set `cards` to `[]` for an empty board.

```json
{"version":1,"columns":[{"id":"todo","name":"todo","color":"#717f96","done":false},{"id":"in-progress","name":"in-progress","color":"#315dda","done":false},{"id":"done","name":"done","color":"#278059","done":true}],"cards":[{"id":"task-1","title":"Review proposal","column":"todo","notes":"","files":[]}]}
```

To move a task, set `column` to the destination column’s string ID. Keep the card ID, attachments, notes and extension fields. The three columns are fixed. Moving a card leaves the overall project status unchanged.
