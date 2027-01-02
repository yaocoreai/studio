---
name: files
description: Edit Studio text files and selections with revision checks, preserving untouched content.
---

# Files

Use relative Markdown links to existing files, e.g. `../Rules.cx/combat.mdx#damage`. Link to the CX folder for the canvas or to the MX folder for a language-aware document.

1. Read with `studio file read "URI" --json`. Preserve the full fragment and revision. Line ranges are inclusive. UTF-16 columns start at 1 and exclude the end.
2. Pipe only the replacement to `studio file write "URI" --revision TOKEN`. Preserve line endings. On conflict reread and reconcile. Never replace the whole file to bypass a selection refusal.
3. Read back the affected range, adjusting its end for the new length. Check adjacent text.
