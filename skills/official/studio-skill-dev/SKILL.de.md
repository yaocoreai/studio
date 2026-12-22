---
name: studio-skill-dev
description: Studio-Skills und zugehörige Ressourcen erstellen, prüfen und paketieren.
---

# Skill-Entwicklung

Passende Skills im Index in AGENTS.md erkennen und nur bei Bedarf mit `studio skill show <id>` lesen. Öffentliche Beschreibungen auf 120 Zeichen begrenzen. Nach Auswahl, Deaktivierung, Update und Entfernung den Index im aktuellen Projekt und den unveränderten Text außerhalb des Blocks prüfen. Andere verbundene Projekte aktualisieren ihren Index beim nächsten Start mit Schreibzugriff automatisch. Ein erneutes studio init entfällt.

Unter Skills oder Plugins den Eintrag öffnen und Typ, Herkunft und Installationsbereich prüfen. Bei gleichem Typ und gleicher ID hat die Projektversion auch im deaktivierten Zustand Vorrang. Die globale Version steht in den Details. Dort lassen sich Skills vorab lesen, verknüpfen und auswählen. Plugin-Schalter gelten für die jeweilige Umgebung. Kennzeichnungen erteilen keine Rechte.

1. Auslöser und erwartetes Ergebnis festlegen. Nur für eine Oberfläche oder Host-Funktionen ein begleitendes Plugin hinzufügen. Eine eindeutige ID aus Kleinbuchstaben und Bindestrichen wählen.
2. Die folgenden drei Dateien im Paketstamm anlegen. IDs, Versionen und Beschreibungen aufeinander abstimmen.

package.json
```json
{"name":"studio-skill-report-review","version":"1.0.0","files":["skill.json","SKILL.md","references","scripts","templates"],"studio":{"type":"skill","manifest":"skill.json"}}
```

skill.json
```json
{"id":"report-review","type":"skill","apiVersion":1,"version":"1.0.0","title":"Berichtsprüfung","description":"Berechnungsgrundlagen und Summen prüfen."}
```

SKILL.md
```markdown
---
name: report-review
description: Berechnungsgrundlagen und Summen prüfen.
---

Nach Zeitraum und Einheit gruppieren, Summen neu berechnen und Abweichungen sowie ungeprüfte Werte melden.
```

3. Entscheidungsschritte und Prüfkriterien dokumentieren. Materialien in `references` relativ verlinken. Wiederkehrende Berechnungen in `scripts` und Ausgabebeispiele in `templates` ablegen. Eingaben, Ausgaben und Nebenwirkungen erläutern. Keine Zugangsdaten, Echtdaten oder Anweisungen zum Umgehen von Berechtigungen aufnehmen.
4. Mit `npm pack --dry-run` prüfen und mit `npm pack` paketieren. In einem temporären HOME und Arbeitsbereich `studio skill install ./package.tgz --local` und `studio skill list --local` ausführen. Passende und unpassende Anfragen, fehlende Eingaben, Aktivierung und Deaktivierung testen. Vor der Verbindung mit externen KI-Werkzeugen gesondert um Zustimmung bitten. Projektanweisungen nicht automatisch ändern und nur mit Zustimmung veröffentlichen.

## Funktionen gezielt nachschlagen

Bei Bedarf studio docs service interactive-document.list-tasks --json ausführen. Die Abfrage erteilt keine Ausführungsrechte. Keine Kataloge in AGENTS.md einbetten und keine geschützten Daten über interne Endpunkte abrufen.

## Tastenkürzel

Die aktuelle Belegung in den Einstellungen prüfen. Tastenkürzel ersetzen keine Berechtigung oder Bestätigung.

`studio docs keybindings --json`

Verwende `primary` oder `keys` und optional `secondary` (etwa `Leader J`). Registriere nur einen Handler und prüfe beide Projektbelegungen und die aktuelle Präfixtaste.
