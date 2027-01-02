---
name: privacy
description: Maskierte Verweise und Zugriffsprobleme beim Studio-Tresor prüfen.
---

# Datenschutz

1. Nur gefilterte Ergebnisse des Dateidienstes verwenden. Maskierte Verweise erhalten. Entsperren erlaubt keinen KI-Zugriff. Bei Klartextbedarf stoppen.
2. Mit fiktiven Daten testen. Nur Vorgang und Fehlerklasse melden. Keine Werte, Schlüssel oder Zuordnungen erfassen und keine Geheimnisse im Chat anfordern.
3. Entsperren, Verschlüsseln, Wiederherstellen und Entfernen der vertrauenswürdigen Oberfläche überlassen. Geschützte Inhalte nie an Modelle senden.

## Datenschutz für Projekte

Das optionale Feld `resourceCapabilities["privacy.resource"]` in project.types bestimmt die Aktionen pro Datei. children delegiert eine Ebene an die Regeln des jeweiligen Projekts. Ohne Deklaration entfällt das Projektmenü für Datenschutz. Einzeldateien behalten ihre eigenen Befehle.
