---
name: ux
description: UI-Seiten mit Codex erzeugen, versionieren und in .ux verknüpfen.
---

# UX

Bei reinen Hotspot-Korrekturen nur die gewählte Version der Seiten-MDX ändern. Bilder und Linien behalten. Bei Bildrastern jeden Zuschnitt vor der Messung prüfen. Geänderte Ziele in der Wiedergabe testen.

Autorisierte Dienste bevorzugen. Versionen erneut lesen und Ergebnisse prüfen. Bei Ablehnung stoppen.

Bei PROJECT_CONFIRMATION_REQUIRED im Gespräch nachfragen. Erst nach Zustimmung innerhalb von zwei Minuten unverändert mit --yes oder confirmed=true wiederholen. Nur für Projektdaten.

`studio extension call ux SERVICE --stdin --json` · CLI / MCP `studio.call` · `ux.SERVICE`

- `create-project` → `{"project":"Store.ux","body":"# Store"}`
- `get-board`, `list-nodes`, `get-project`, `resolve-document-entry`, `verify-resource` → `{"project":"Store.ux"}`
- `create-tasks` → `{"project":"Store.ux","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Review checkout","columnId":"todo"}]}`
- `complete-task` → `{"project":"Store.ux","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Store.ux","expectedRevision":"CANVAS_REVISION","text":"Checkout","x":620,"y":32}`
- `studio open Store.ux --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` Nur bei verbundenem Studio-Tab `--verify` verwenden, sonst weglassen.


Nach der Auflösung von `studio://ux/dev/site.ux` die Pfadsegmente einmal dekodieren. Im lokalen Ordner `/dev/site.ux` vor Änderungen die MDX-Einstiege prüfen. Eine URI nie als Befehl ausführen.

Lies `theme.mdx` und `index.json`. Definiere Zielgruppe, Ablauf, Maße, Farben, Schrift, Abstände und gemeinsame Bildanweisungen. Erzeuge mit Codex für jede Seite ein vollständiges Bildschirmbild ohne Geräterahmen. Speichere jede Version als eigene Datei in `asset/`. Eine MDX-Datei pro Seite. Hänge Bildpfad, eindeutige ID, Beschreibung, tatsächlichen Prompt und Klickbereiche an. Die letzte Version ist aktuell. Bewahre frühere Bilder. Miss x, y, Breite und Höhe ab der linken oberen Ecke relativ zum Bild (0 bis 1). Prüfe alle Zielseiten. Verwende `./index.mdx` als Einstieg und File-Knoten ohne feste Höhe. Erhalte Board und manuelle Linien. Prüfe die gespeicherten Revisionen.

Die Startseite ist `index.mdx`, die Gestaltung steht in `theme.mdx`. Abspielen beginnt mit der aktuellen Startseite, Ab hier abspielen mit der ausgewählten Version. Klickbereiche sind zunächst unsichtbar. Teste Navigation, Zurück und Neustart.

Vor der Generierung `index.mdx`, frühere Versionen und Bilder prüfen. Bei reinen Änderungen der Klickbereiche Bild und Prompt beibehalten.

> Erzeuge einen vollständigen Screenshot für [Seite, Zustand, Sprache, Maße]. Übernimm Raster, Schrift, Farben und Navigation aus [Referenz]. Ändere nur [Details]. Zeige [Abschnitte und genaue Texte] von oben nach unten mit getrennten Schaltflächen. Zeige den gesamten scrollbaren Inhalt ohne Geräterahmen, Markierungen oder Werkzeuge.

Platzhalter ausfüllen, Text und Layout prüfen und Klickbereiche am fertigen Bild messen. Überschneidungen und Erreichbarkeit ab Startseite prüfen. Vor Verschieben oder Löschen historische Versionen, Themenlinks, Karten und Knoten prüfen. Die drei Stammdateien erhalten. Geänderte Versionen und ungeprüfte Wege melden.

Beziehungen getrennt in `canvas.lines` in `index.json` speichern. Keine Linien aus Klickbereichen erzeugen.

`index.mdx`

```json ux-page
{"id":"index","versions":[{"id":"v1","image":"asset/index-v1.png","description":"Storefront","prompt":"Mobile storefront, 390 × 844, ivory background, orange Shop button","hotspots":[{"x":0.1,"y":0.8,"width":0.8,"height":0.08,"target":"shop.mdx"}]}]}
```

`index.json → canvas.nodes[]`

```json
{"id":"index","title":"index.mdx","component":"File","props":{"src":"./index.mdx"},"x":640,"y":32,"width":390}
```

[Canvas · Board](./references/views.md)
