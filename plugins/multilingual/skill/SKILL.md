---
name: multilingual
description: Open .mx folders by language and edit their Markdown or MDX source.
---

# Multilingual document

Open .mx folders by language and edit their Markdown or MDX source.

`Guide.mx/en.md` · `Guide.mx/zh-CN.mdx`

`studio extension resolve Guide.mx --json`

## ResourceView · CX / MX

A CX folder needs only index.json. Use File nodes for optional content. MX selects a readable language file and delegates it to the active viewer. The language selector shares the file toolbar. Switching back to automatic selection clears the local override. Relative links and writes use the actual Markdown or MDX path. Neither plugin requires the other.

For an independent folder viewer, register project.types and resource.views. Declare viewerCapabilities.embed only for safe embedding. Pass the real listed child and the parent Item to ResourceView as item and container. Pass presentation with resource, title, instanceId, mode and selector (label, value, options) plus onSelectOption. A viewer declaring inlineToolbar displays the selector and calls returnViewResult after resolving any unsaved changes. Otherwise provide a local selector. Never bypass read-only, guarded or blocked flags. See tests/fixtures/variant-view.
