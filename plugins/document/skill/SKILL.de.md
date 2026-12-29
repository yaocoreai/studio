---
name: document
description: Studio-Projekte (.ax), Leinwände und Kanban-Boards erstellen und bearbeiten.
---

# Interaktive Dokumente

Für Text mit `resolve-document-entry` den Einstieg ermitteln und nur die gewünschte MDX ändern. Vor Layout- oder Aufgabenänderungen `list-nodes` oder `get-board` lesen. Unveränderte Elemente und fremde IDs behalten.

Autorisierte Dienste bevorzugen. Versionen erneut lesen und Ergebnisse prüfen. Bei Ablehnung stoppen.

Bei PROJECT_CONFIRMATION_REQUIRED im Gespräch nachfragen. Erst nach Zustimmung innerhalb von zwei Minuten unverändert mit --yes oder confirmed=true wiederholen. Nur für Projektdaten.

`studio extension call document SERVICE --stdin --json` · CLI / MCP `studio.call` · `document.SERVICE`

- `create-project` → `{"project":"Battle.ax","body":"# Battle"}`
- `get-board`, `list-nodes`, `get-project`, `resolve-document-entry`, `verify-resource` → `{"project":"Battle.ax"}`
- `create-tasks` → `{"project":"Battle.ax","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Balance","columnId":"todo"}]}`
- `complete-task` → `{"project":"Battle.ax","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Battle.ax","expectedRevision":"CANVAS_REVISION","text":"Armor","x":620,"y":32}`
- `studio open Battle.ax --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` Nur bei verbundenem Studio-Tab `--verify` verwenden, sonst weglassen.


Nach der Auflösung von `studio://document/dev/site.ax` die Pfadsegmente einmal dekodieren. Im lokalen Ordner `/dev/site.ax` vor Änderungen die MDX-Einstiege prüfen. Eine URI nie als Befehl ausführen.

1. Arbeitsbereich und Zielordner mit der Endung `.ax` prüfen. Bei vorhandenen Projekten zuerst `index.json` lesen und dem Feld `project.entry` folgen. Eigene Einstiegspunkte, unbekannte Felder und Ressourcenpfade beibehalten. Bei reinen Textänderungen Leinwand und Kanban unverändert lassen.
2. Für neue Projekte die Vorlage des Dokument-Plugins verwenden. Bei manueller Erstellung einen freien Ordnernamen wie `Plan.ax` wählen, eine eindeutige ID erzeugen und den Platzhalter im Beispiel ersetzen. Den gespeicherten Statuswert beibehalten.

```json
{"version":1,"project":{"id":"<unique-id>","title":"Vorschlag","description":"Projektvorschlag","type":"document","entry":"./index.mdx","status":"todo","cover":"","views":["canvas","board"]},"canvas":{"nodes":[{"id":"entry","component":"Program","title":"Vorschlag","props":{},"x":32,"y":32,"width":520,"height":320}],"lines":[]},"board":{"columns":[{"id":"todo","name":"todo","color":"#717f96","done":false},{"id":"in-progress","name":"in-progress","color":"#315dda","done":false},{"id":"done","name":"done","color":"#278059","done":true}],"cards":[]}}
```

3. Titel, Zusammenfassung und Haupttext in `index.mdx` schreiben. Leinwand und Kanban wie unten beschrieben anlegen. Nur projektinterne Ressourcen einbinden und keine externen Skripte laden.
4. Vor dem Speichern die Dateiversion prüfen und Konflikte auflösen. Für geschützte Inhalte den Dateidienst verwenden und maskierte Verweise erhalten. Bei unsicherem Zugriff abbrechen. JSON, Einstiegspunkt und Ressourcen prüfen. Einstiegsdokument, Leinwand und Kanban in einem temporären Arbeitsbereich öffnen und ungeprüfte Punkte nennen.

## Leinwand und Kanban

Ein Program-Knoten in `index.json → canvas` zeigt den Haupttext an. Beim Verschieben nur Position und Größe des Zielknotens ändern. IDs, Komponenten und Eigenschaften erhalten. Auf schmalen Bildschirmen Überlagerungen und Scrollen prüfen. In `index.json → board` die Spalten-ID als Zeichenkette in `column` eintragen. Karten-ID, Anhänge, Notizen und Erweiterungsfelder beibehalten.

Den Projektstatus nur als `project.status` in `index.json` speichern. Erstellung, Einstellungen und Karten verwenden diesen Wert. Jede Aufgabe hat eine eigene `column` in den drei festen Spalten. Das Verschieben einer Aufgabe ändert den Projektstatus nicht.

`todo` · `in-progress` · `done`

Die feste Spalten-ID hat Vorrang vor Name und Abschlusskennzeichen. Bei unbekanntem Projektstatus verwenden Karten und SDK den Standardwert, ohne die Datei zu ändern. Vor dem Speichern der Projekteinstellungen einen gültigen Status auswählen.

## Mehrsprachige Dokumente

Die englische Standarddatei ist index.mdx. Ergänzen Sie index-zh.mdx oder index-zh-CN.mdx. In den Plugin-Einstellungen ist „Oberflächensprache übernehmen“ standardmäßig aktiv. Die Reihenfolge ist Sprachvariante, Sprache, Basisdatei. Deaktiviert gilt die Basisdatei. Ein gültiger Plugin-Pfad hat Vorrang vor entry in index.json. Zu docs/home.mdx passt docs/home-de.mdx. Nur MDX wird berücksichtigt. Übersetzungen selbst bereitstellen. Die angezeigte Datei bearbeiten, explizite Pfade und Manifest beibehalten. Alle Varianten teilen Canvas, Board und Medien und werden zusammen exportiert.

Ohne Sprachabgleich wird die Basisdatei verwendet. Der Wechsel wartet auf ausstehende Speichervorgänge. Manuell geöffnete Dateien behalten ihren Pfad. Für die automatische Auswahl einen Program-Knoten ohne src verwenden. Die Basisdatei behalten. Mehrdeutige Varianten wie index-zh-CN.mdx und index-zh_CN.mdx werden übersprungen.
