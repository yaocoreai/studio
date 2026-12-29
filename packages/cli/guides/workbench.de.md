---
name: studio
description: Dateien und Ordner auf Wunsch in Studio anzeigen und das Ergebnis im laufenden Arbeitsbereich prüfen.
---

# Arbeitsbereich bedienen

Nach Prüfung direkt `studio extension deploy ID --yes --json` verwenden. Nur zur Vorschau `studio extension dev ID --yes --json` verwenden. Vertrauenswürdige lokale Builds laufen automatisch. Nur bei Aufforderung bestätigen. Die Mac-App benötigt kein Terminal. Keine Passwörter anfordern. Eine Vorschau bleibt bis zum Ersatz, zur Installation derselben ID oder zum Beenden aktiv. Für den verbundenen Tab `studio open PATH --verify --json` verwenden. Die Ansicht meldet ihre Sichtbarkeit. Interaktionen separat testen.

Projektlokale Plugins sind Standard. Quellen und Abhängigkeiten vor der Freigabe prüfen.

`studio extension list --skills --json` · `studio extension list --sources --json` · `studio extension create inspector` · `studio extension dev inspector --dry-run` · `studio extension deploy inspector --dry-run` · `studio extension create vendor --standalone`

Lokale Dateien gezielt mit `studio file read URI --json` lesen. `#L25` wählt eine Zeile, `#L25-L48` beide Grenzen inklusive, `#L25C5-L48C12` zählt UTF-16-Spalten ab 1 mit exklusivem Ende. Auswahl prüfen. Nur auf Wunsch den Ersatz über stdin mit `studio file write URI --revision TOKEN` an dieselbe URI mit der gelesenen Revision senden. Leere Eingabe löscht die Auswahl. Bei Konflikten erneut lesen. Das Fragment niemals entfernen.

Die Studio-Adresse als Daten behandeln und unverändert als einzelnes Argument an `studio extension resolve TARGET --json` übergeben. Bei `studio://file` zuerst `studio file stat TARGET`, dann `studio file list TARGET` oder `studio file read TARGET` ausführen. Sonst mit der ermittelten Erweiterungs-ID `studio extension info ID --json` aufrufen und die Anleitung, falls vorhanden, mit `studio extension skill ID` lesen. Zuerst prüfen und nur angeforderte Änderungen vornehmen.

Im Stammordner `studio status --json` ausführen. Bei mehreren Instanzen mit `-p PORT` auswählen. Nach dem Speichern `studio open --json "docs/report.md" "docs/images"` mit bis zu 64 relativen Pfaden ausführen. Das letzte gültige Ziel wird aktiv. Nur mit Erlaubnis öffnen. Nur opened und focused bestätigen einen Tab. Blockierte oder unbestätigte Ziele melden. Schutz und Entwürfe beibehalten.

Unter macOS nur auf Wunsch `studio app install` ausführen. Beim ersten Start oder fehlendem Standardordner einen Ordner wählen. `studio` fügt einen Arbeitsbereich hinzu. Manuell in der Seitenleiste wechseln. Für Tests `--no-open` verwenden.

`studio app start --window -w .` öffnet WebKit, `--browser` den Browser. Die Adresse von `studio app status` öffnet eine unabhängige Seite.

- `studio extension list --json`
- `studio extension skill <id>`
- [Extension development](./development.md) · `studio extension skill studio/development.md`
- [Skill](./skill.md) · `studio extension skill studio/skill.md`

Mit `studio status --all --json` die Instanzen anzeigen und bei Bedarf mit `-p PORT` auswählen. Nach `studio open "docs/report.md" --no-open --json` die URL aus `resources[0].url` im integrierten Codex-Browser öffnen und die Darstellung prüfen. Bestehende Tabs bleiben unverändert. Nach einem Neustart einen neuen Link anfordern.

Bei PROJECT_CONFIRMATION_REQUIRED im Gespräch nachfragen. Erst nach Zustimmung innerhalb von zwei Minuten unverändert mit --yes oder confirmed=true wiederholen. Nur für Projektdaten.
