---
name: files
description: Studio-Textdateien und Auswahlen mit Versionsprüfung bearbeiten.
---

# Dateien

Relative Markdown-Links verwenden, etwa `../Rules.cx/combat.mdx#damage`.

1. Mit `studio file read "URI" --json` lesen. Fragment und Revision behalten. Zeilen sind inklusive, UTF-16-Spalten beginnen bei 1 und schließen das Ende aus.
2. Nur den Ersatz an `studio file write "URI" --revision TOKEN` übergeben. Zeilenenden erhalten. Bei Konflikten neu lesen und abgleichen. Ablehnung nie durch vollständiges Überschreiben umgehen.
3. Das Ende an die neue Länge anpassen und den Bereich samt Nachbartext prüfen.
