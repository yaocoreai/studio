---
name: multilingual
description: Mehrsprachige .mx-Ordner öffnen und Markdown oder MDX bearbeiten.
---

# Mehrsprachiges Dokument

Mehrsprachige .mx-Ordner öffnen und Markdown oder MDX bearbeiten.

`Guide.mx/en.md` · `Guide.mx/zh-CN.mdx`

`studio extension resolve Guide.mx --json`

## ResourceView · CX / MX

CX benötigt nur index.json. Inhalte sind optionale File-Knoten. MX bietet die Sprachwahl in der Dateileiste an. Automatische Auswahl löscht die lokale Präferenz. Links und Änderungen beziehen sich auf die echte Datei. Beide Plugins funktionieren unabhängig. Eigene Ansichten nutzen viewerCapabilities.embed und ResourceView mit container, item, presentation.selector und onSelectOption. Bei inlineToolbar zuerst ungesicherte Änderungen klären und dann returnViewResult aufrufen. Beispiel unter tests/fixtures/variant-view.
