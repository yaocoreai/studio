---
name: explorer
description: Studio-Ressourcen öffnen, Anzeigeprobleme prüfen und Projektordner erkennen.
---

# Ressourcen

1. Den vollständigen Pfad oder die studio://file-Adresse in Anführungszeichen setzen. `studio file stat "URI" --json` zeigt den Typ, `studio extension resolve "URI" --json` den Anbieter. Projektordner können als eine Ressource erscheinen.
2. Mit `studio open "URI" --verify --json` öffnen. Temporäre Auswahl vor dem Ändern der Standardansicht prüfen. Schutzbeschränkungen beachten. Nur bei verbundenem Studio-Tab `--verify` verwenden, sonst weglassen.
3. Bei Favoriten und Verlauf nur den Eintrag entfernen, die Datei behalten.
