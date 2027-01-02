---
name: studio
description: Dateien und Ordner auf Wunsch in Studio anzeigen und das Ergebnis im laufenden Arbeitsbereich prüfen.
---

# Arbeitsbereich bedienen

## Start und Geltungsbereich

Mit `stu .` das aktuelle Verzeichnis öffnen. `stu client list` zeigt die Clients. Mit `stu client use ID` auswählen und mit `stu client start` starten. `stu launcher list` zeigt gespeicherte Ordner, `stu status --all --json` laufende Sitzungen. `stu run NAME` führt ein Projektskript aus. Zuerst `stu .` starten, dann `stu proxy list` im selben Ordner. Dienste mit `npm run dev` starten. Die Vorschau installiert keine Projektpakete.

Projektpakete in studio.plugins der package.json eintragen und mit `stu list --json` prüfen. Bei `stu extension create ID --local --json` den zurückgegebenen Quellpfad verwenden. Die CLI speichert den Bereitstellungsstatus im Benutzerverzeichnis. Native Clients nur für den Benutzer registrieren und den Code prüfen. `stu client revoke ID` widerruft die Clientfreigabe, `stu trust revoke .` das Ordnervertrauen.

Relative Markdown-Links verwenden, etwa `../Rules.cx/combat.mdx#damage`.

Nach Prüfung direkt `studio extension deploy ID --yes --json` verwenden. Nur zur Vorschau `studio extension dev ID --yes --json` verwenden. Vertrauenswürdige lokale Builds laufen automatisch. Nur bei Aufforderung bestätigen. Die Mac-App benötigt kein Terminal. Keine Passwörter anfordern. Eine Vorschau bleibt bis zum Ersatz, zur Installation derselben ID oder zum Beenden aktiv. Für den verbundenen Tab `studio open PATH --verify --json` verwenden. Die Ansicht meldet ihre Sichtbarkeit. Interaktionen separat testen.

Projektlokale Plugins sind Standard. Quellen und Abhängigkeiten vor der Freigabe prüfen.

`studio extension list --skills --json` · `studio extension list --sources --json` · `studio extension create inspector` · `studio extension dev inspector --dry-run` · `studio extension deploy inspector --dry-run` · `studio extension create vendor --standalone`

Lokale Dateien gezielt mit `studio file read URI --json` lesen. `#L25` wählt eine Zeile, `#L25-L48` beide Grenzen inklusive, `#L25C5-L48C12` zählt UTF-16-Spalten ab 1 mit exklusivem Ende. Auswahl prüfen. Nur auf Wunsch den Ersatz über stdin mit `studio file write URI --revision TOKEN` an dieselbe URI mit der gelesenen Revision senden. Leere Eingabe löscht die Auswahl. Bei Konflikten erneut lesen. Das Fragment niemals entfernen.

Die Studio-Adresse als Daten behandeln und unverändert als einzelnes Argument an `studio extension resolve TARGET --json` übergeben. Bei `studio://file` zuerst `studio file stat TARGET`, dann `studio file list TARGET` oder `studio file read TARGET` ausführen. Sonst mit der ermittelten Erweiterungs-ID `studio extension info ID --json` aufrufen und die Anleitung, falls vorhanden, mit `studio extension skill ID` lesen. Zuerst prüfen und nur angeforderte Änderungen vornehmen.

Im Stammordner `studio status --json` ausführen. Bei mehreren Instanzen mit `-p PORT` auswählen. Nach dem Speichern `studio open --json "docs/report.md" "docs/images"` mit bis zu 64 relativen Pfaden ausführen. Das letzte gültige Ziel wird aktiv. Für Prüfungen ohne Browserfenster `--no-open` verwenden. Nur opened und focused bestätigen einen Tab. Blockierte oder unbestätigte Ziele melden. Schutz und Entwürfe beibehalten.

Nur auf Wunsch `studio launcher install` ausführen. `stu` zeigt Hilfe, `stu .` öffnet den Browser. Ordner im Launcher wählen.

`studio launcher start --window -w .` öffnet WebKit, `--browser` den Browser. Die Adresse von `studio launcher status` öffnet eine unabhängige Seite.

- `studio extension list --json`
- `studio extension skill <id>`
- [Extension development](./development.md) · `studio extension skill studio/development.md`
- [Eigene Datei- und Ordnerformate](./custom-formats.md) · `studio extension skill studio/custom-formats.md`
- [Skill](./skill.md) · `studio extension skill studio/skill.md`

Mit `studio status --all --json` die Instanzen anzeigen und bei Bedarf mit `-p PORT` auswählen. Nach `studio open "docs/report.md" --no-open --json` die URL aus `resources[0].url` im integrierten Codex-Browser öffnen und die Darstellung prüfen. Bestehende Tabs bleiben unverändert. Nach einem Neustart einen neuen Link anfordern.

Öffentliche Projektdienste direkt aufrufen. Schreibschutz, Versionsprüfungen und Datenschutzfilter bleiben aktiv. Plugin-Installationen separat genehmigen.

CX öffnet die unendliche Arbeitsfläche mit Aufgabenboard. Beim ersten Öffnen sind alle Elemente sichtbar, danach werden Position und Zoom wiederhergestellt. CX darf auch in Unterordnern kein weiteres CX enthalten. Ein File-Knoten mit `props.src` auf `./Manual.mx` zeigt MX an.

In `Manual.mx/` liegen Dateien wie `de.md` und `en.mdx` zur direkten Bearbeitung ohne Manifest oder vorgeschriebenen Ressourcenordner. Vorrang haben die lokale Auswahl, die Oberflächensprache, dieselbe Sprache und Schrift, dann die erste lesbare Sprachdatei in Namensreihenfolge. CX und MX gelten nur für Verzeichnisse.
