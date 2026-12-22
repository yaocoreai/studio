---
name: studio-workbench
description: Dateien und Ordner auf Wunsch in Studio anzeigen und das Ergebnis im laufenden Arbeitsbereich prüfen.
---

# Arbeitsbereich bedienen

Im Stammordner `studio status --json` ausführen. Bei mehreren Instanzen mit `-p PORT` auswählen. Nach dem Speichern `studio open --json "docs/report.md" "docs/images"` mit bis zu 64 relativen Pfaden ausführen. Das letzte gültige Ziel wird aktiv. Nur mit Erlaubnis über `--start` starten. Nur opened und focused bestätigen einen Tab. Blockierte oder unbestätigte Ziele melden. Schutz und Entwürfe beibehalten.

Unter macOS nur auf Wunsch `studio app install` ausführen. Beim ersten Start oder fehlendem Standardordner einen Ordner wählen. `studio` fügt einen Arbeitsbereich hinzu. Manuell in der Seitenleiste wechseln. Für Tests `--no-open` verwenden.

`studio app start --window -w .` öffnet WebKit, `--browser` den Browser. Die Adresse von `studio app status` öffnet eine unabhängige Seite.
