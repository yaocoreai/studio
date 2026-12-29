---
name: layout
description: Diagnose missing Studio navigation, language, theme and AI guide settings.
---

# Workbench layout

1. For a missing view, check the active layout and the contributing extension in Settings. Use `studio extension list --json` to identify disabled or shadowed copies.
2. For missing guidance, compare `studio extension list --skills --json` with the workbench and individual extension selections. Direct lookup via `studio extension skill ID` does not require discovery.
3. Use Settings for language and theme changes. Verify the affected window. Never enable discovery or approve native code as a side effect.
