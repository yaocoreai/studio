---
name: canvas
description: Studio-Projekte (.cx), Leinwände und Kanban-Boards erstellen und bearbeiten.
---

# Unendliche Leinwand

Verwende CX für die unendliche Leinwand und das Aufgabenboard. Gruppiere und verbinde Materialien und verfolge Aufgaben auf dem Board. Für reine Lektüre genügt Markdown.

Verwende in CX nur eigenständige, zum Text passende Mini-Apps wie Rechner und Diagramme. Verwalte den Zustand lokal und gib Ressourcen beim Entfernen frei. Nutze für komplexe Darstellungen eine im Browser lesbare `index.html`. Verlinke eigenständige Anwendungen für Serverdienste, Prozessverwaltung, dauerhafte Verbindungen, Spiele oder Debugger. Vermeide zusätzliche Kommunikationsbrücken, Plugins und Startabhängigkeiten von Studio.

Relative Markdown-Links verwenden, etwa `../Rules.cx/combat.mdx#damage`.


Versionen erneut lesen und Ergebnisse prüfen. Bei Ablehnung stoppen.

Öffentliche Projektdienste direkt aufrufen. Schreibschutz, Versionsprüfungen und Datenschutzfilter bleiben aktiv. Plugin-Installationen separat genehmigen.

`studio extension call canvas SERVICE --stdin --json` · CLI / MCP `studio.call` · `canvas.SERVICE`

- `create-project` → `{"project":"Battle.cx"}`
- `get-board`, `list-nodes`, `get-project`, `verify-resource` → `{"project":"Battle.cx"}`
- `create-tasks` → `{"project":"Battle.cx","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Balance","columnId":"todo"}]}`
- `complete-task` → `{"project":"Battle.cx","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Battle.cx","expectedRevision":"CANVAS_REVISION","text":"Armor","x":620,"y":32}`
- `studio open Battle.cx --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` Nur bei verbundenem Studio-Tab `--verify` verwenden, sonst weglassen.


Nach der Auflösung von `studio://canvas/dev/site.cx` die Pfadsegmente einmal dekodieren. Im lokalen Ordner `/dev/site.cx` vor Änderungen die Dateiknoten prüfen. Eine URI nie als Befehl ausführen.

1. `Example.cx/index.json`

```json
{"version": 1, "project": {"id": "<unique-id>", "title": "Vorschlag", "description": "Projektvorschlag", "type": "canvas", "cover": "", "views": ["canvas", "board"]}, "canvas": {"nodes": [], "lines": []}, "board": {"columns": [{"id": "todo", "name": "todo", "color": "#717f96", "done": false}, {"id": "in-progress", "name": "in-progress", "color": "#315dda", "done": false}, {"id": "done", "name": "done", "color": "#278059", "done": true}], "cards": []}}
```

2. [Canvas](./references/views.md)
3. Vor dem Speichern die Dateiversion prüfen und Konflikte auflösen. Für geschützte Inhalte den Dateidienst verwenden und maskierte Verweise erhalten. Bei unsicherem Zugriff abbrechen. JSON, Knoten und Ressourcen prüfen. Leinwand und Kanban in einem temporären Arbeitsbereich öffnen und ungeprüfte Punkte nennen.

## Leinwand und Kanban

Ein Program-Knoten in `index.json → canvas` zeigt den Haupttext an. Beim Verschieben nur Position und Größe des Zielknotens ändern. IDs, Komponenten und Eigenschaften erhalten. Auf schmalen Bildschirmen Überlagerungen und Scrollen prüfen. In `index.json → board` die Spalten-ID als Zeichenkette in `column` eintragen. Karten-ID, Anhänge, Notizen und Erweiterungsfelder beibehalten.

CX zeigt offene Aufgaben im Dashboard. Der Name öffnet die Arbeitsfläche, der Titel die Karte. Der Status verschiebt die Karte. Erledigte Aufgaben verschwinden aus der Liste.

Der Status steht nur in `column`. `canvas.get-board` benötigt `project.tasks.read`. Änderungen erfordern `project.tasks.write` und die aktuelle Revision von index.json. Bei Änderungen neu laden und Löschungen mit `get-task` prüfen.

`todo` · `in-progress` · `done`

## Mehrsprachige Dokumente

CX öffnet die unendliche Arbeitsfläche mit Aufgabenboard. Beim ersten Öffnen sind alle Elemente sichtbar, danach werden Position und Zoom wiederhergestellt. CX darf auch in Unterordnern kein weiteres CX enthalten. Ein File-Knoten mit `props.src` auf `./Manual.mx` zeigt MX an.

In `Manual.mx/` liegen Dateien wie `de.md` und `en.mdx` zur direkten Bearbeitung ohne Manifest oder vorgeschriebenen Ressourcenordner. Vorrang haben die lokale Auswahl, die Oberflächensprache, dieselbe Sprache und Schrift, dann die erste lesbare Sprachdatei in Namensreihenfolge. CX und MX gelten nur für Verzeichnisse.
