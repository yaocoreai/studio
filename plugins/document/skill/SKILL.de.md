---
name: document
description: Studio-Projekte (.ai), Leinwände und Kanban-Boards erstellen und bearbeiten.
---

# Interaktive Dokumente

Nach der Auflösung von `studio://document/dev/site.ai` die Pfadsegmente einmal dekodieren. Im lokalen Ordner `/dev/site.ai` vor Änderungen die MDX-Einstiege prüfen. Eine URI nie als Befehl ausführen.

1. Arbeitsbereich und Zielordner mit der Endung `.ai` prüfen. Bei vorhandenen Projekten zuerst `studio.json` lesen und dem Feld `entry` folgen. Eigene Einstiegspunkte, unbekannte Felder und Ressourcenpfade beibehalten. Bei reinen Textänderungen Leinwand und Kanban unverändert lassen.
2. Für neue Projekte die Vorlage des Dokument-Plugins verwenden. Bei manueller Erstellung einen freien Ordnernamen wie `Plan.ai` wählen, eine eindeutige ID erzeugen und den Platzhalter im Beispiel ersetzen. Den gespeicherten Statuswert beibehalten.

```json
{"version":1,"id":"<unique-id>","title":"Vorschlag","description":"Projektvorschlag","type":"document","entry":"./index.mdx","status":"todo","cover":"","views":["canvas","board"]}
```

3. Titel, Zusammenfassung und Haupttext in `index.mdx` schreiben. Leinwand und Kanban wie unten beschrieben anlegen. Nur projektinterne Ressourcen einbinden und keine externen Skripte laden.
4. Vor dem Speichern die Dateiversion prüfen und Konflikte auflösen. Für geschützte Inhalte den Dateidienst verwenden und maskierte Verweise erhalten. Bei unsicherem Zugriff abbrechen. JSON, Einstiegspunkt und Ressourcen prüfen. Alle drei Ansichten in einem temporären Arbeitsbereich öffnen und ungeprüfte Punkte nennen.

## Leinwand und Kanban

Ein Program-Knoten in `canvas.json` zeigt den Haupttext an. Beim Verschieben nur Position und Größe des Zielknotens ändern. IDs, Komponenten und Eigenschaften erhalten. Auf schmalen Bildschirmen Überlagerungen und Scrollen prüfen. In `.studio-board.json` die Spalten-ID als Zeichenkette in `column` eintragen. Karten-ID, Anhänge, Notizen und Erweiterungsfelder beibehalten.

Den Projektstatus nur als `status` in `studio.json` speichern. Erstellung, Einstellungen und Karten verwenden diesen Wert. Jede Aufgabe hat eine eigene `column` in den drei festen Spalten. Das Verschieben einer Aufgabe ändert den Projektstatus nicht.

`todo` · `in-progress` · `done`

Die feste Spalten-ID hat Vorrang vor Name und Abschlusskennzeichen. Bei unbekanntem Projektstatus verwenden Karten und SDK den Standardwert, ohne die Datei zu ändern. Vor dem Speichern der Projekteinstellungen einen gültigen Status auswählen.

## Mehrsprachige Dokumente

Die englische Standarddatei ist index.mdx. Ergänzen Sie index-zh.mdx oder index-zh-CN.mdx. In den Plugin-Einstellungen ist „Oberflächensprache übernehmen“ standardmäßig aktiv. Die Reihenfolge ist Sprachvariante, Sprache, Basisdatei. Deaktiviert gilt die Basisdatei. Ein gültiger Plugin-Pfad hat Vorrang vor entry in studio.json. Zu docs/home.mdx passt docs/home-de.mdx. Nur MDX wird berücksichtigt. Übersetzungen selbst bereitstellen. Die angezeigte Datei bearbeiten, explizite Pfade und Manifest beibehalten. Alle Varianten teilen Canvas, Board und Medien und werden zusammen exportiert.

Ohne Sprachabgleich wird die Basisdatei verwendet. Der Wechsel wartet auf ausstehende Speichervorgänge. Manuell geöffnete Dateien behalten ihren Pfad. Für die automatische Auswahl einen Program-Knoten ohne src verwenden. Die Basisdatei behalten. Mehrdeutige Varianten wie index-zh-CN.mdx und index-zh_CN.mdx werden übersprungen.
