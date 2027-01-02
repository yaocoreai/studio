---
name: local-fs
description: Browse local files and search permitted content.
---

Browse local files and search permitted content.

`stu search TERM --content`

Use a running workbench. Respect each provider’s search policy and report a refusal. Never retry through direct disk access to bypass a provider.

```sh
stu search TERM --scope docs --content --json
```
