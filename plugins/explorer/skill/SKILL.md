---
name: explorer
description: Locate and open Studio resources, diagnose viewer selection and distinguish project folders from ordinary files.
---

# Resources

1. Keep the full quoted path or studio://file URI. Check `studio file stat "URI" --json` for the physical type and `studio extension resolve "URI" --json` for the handler. A project directory can open as one resource.
2. Open the requested target with `studio open "URI" --verify --json`. Check temporary viewer choices before changing defaults. Respect protected viewer restrictions. Use `--verify` only with a connected Studio tab. Otherwise omit it.
3. For recent items or favorites, remove only the list entry. Leave the underlying file intact.
