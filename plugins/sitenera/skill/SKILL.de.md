---
name: sitenera
description: CMS-Felder und Seiten in der Standardsprache über autorisierte Sitenera-Adressen bearbeiten.
---

# Sitenera

Die freigegebene SSR-Auswahl enthält die Quellposition und CMS-Felder der Seite. `studio-sitenera selection "$ROOT" --json` · `studio file read "$ROOT/selection.json" --json`

Bei binding.writable einen JSON-Skalar mit der Revision der Auswahl an den Befehl übergeben. Bei unklarer Bindung den Quelltext prüfen. `studio-sitenera edit "$ROOT" --revision "$REV" --json`

Bild oder Inline-Hintergrund ersetzen (PNG, JPEG, GIF, WebP, AVIF ≤ 8 MiB) `studio-sitenera image "$ROOT" --revision "$REV" --json < photo.png`

„Quellcode anzeigen“ verbindet Astro-Elemente der lokalen Vorschau mit ihrem Quellcode. Zum Testen von Links deaktivieren.

„Quellcode bearbeiten“ öffnet den Dateibaum, den Editor und die SSR-Vorschau. Lokales Speichern aktualisiert die laufende Vorschau.

Codex-Zugriff, Prozesse und Migrationen befinden sich unter „Erweiterte Optionen“.

Service verbinden und Codex separat autorisieren. Keine Schlüssel im Chat. URIs unverändert übernehmen. Unter content Modul und Eintrag wählen. fields.json oder page.json lesen. Nur gewünschte Werte im vollständigen JSON-Objekt ändern. Mit derselben URI und Revision speichern und erneut lesen. Änderungen betreffen das Live-CMS. Bei Fehlern oder Maskierung anhalten.

```sh
studio file list "$CONTENT_URI" --json
studio file list "$MODULE_URI" --json
studio file list "$ENTRY_URI" --json
studio file read "$URI" --json
studio file write "$URI" --revision "$REVISION" --json < edited.json
studio file read "$URI" --json
```

nextCursor → `studio file list "$MODULE_URI" --cursor "$NEXT_CURSOR" --json`

MCP · studio.call · list / read / write · payload.cursor / payload.text / payload.revision

themes enthält lokale Texte und remote-themes die Entwürfe im Service. snapshot.json ist schreibgeschützt. Ausführung und Veröffentlichung getrennt prüfen und bestätigen lassen.

```sh
studio file list "$ROOT/remote-themes" --json
studio-sitenera review "$ROOT" "$THEME" --source "$SOURCE" --webunit "$WEBUNIT" --service "$API"
```

Vorschau, Build und Pages sind im Projekt verfügbar. Der private native Dienst ist für die Bedienoberfläche reserviert. Keine Cloudflare-Token anfordern.

Bilder und Schriften über die Projektansicht synchronisieren. Maximal 8 MiB pro Binärdatei und 24 MiB insgesamt. Status ist nicht heruntergeladen, nicht hochgeladen oder online. Immer die neueste Revision verwenden.

SSR, SSG und Pages verwenden lokale Dateien desselben Themes und laden nur fehlende Dateien herunter. Der Entwurf bleibt unverändert.

SSR führt lokale und vom Service gelieferte Änderungen automatisch aus und aktualisiert veröffentlichte CMS-Daten. Lokale Änderungen haben Vorrang. Starte nur vertrauenswürdige Themes.

Neue Projekte starten mit `project.json` und `{"version":3}`. Website erstellen, verbinden oder als ZIP importieren. `source/` und `themes/` entstehen bei Bedarf. `sync.json` speichert Prüfsummen. Lokale Änderungen bleiben erhalten.

„Quellcode vorbereiten“ verwendet lokales source/ zuerst. Nur nach Bestätigung per HTTPS klonen und fehlende Pakete mit npm ohne Skripte installieren. Vorhandene Dateien bleiben erhalten.

Lokale Prozesse starten, stoppen, neu starten und Diagnose anzeigen. Verbundene Vorschauen verwenden den Online-Service. Öffentliche Anfragen können Live-Daten ändern. `service.mode=local` startet Web + Service auf einem dynamischen Port mit möglicher lokaler Datenbankmigration. `admin.mode=local` erlaubt Admin auf einem eigenen dynamischen Port.

„Datenbank initialisieren“ führt lokale SQLite-Migrationen aus. Vorher sichern. Web starten und die Website für localhost direkt im Projekt erstellen. Standalone benötigt source/.env.standalone. Wenn Web beendet wird, stoppt auch der lokale Admin. Beim Neustart bleibt er aktiv.

Automatisch mit `cloudflare.accountId` und `cloudflare.domain` ohne `workers` bereitstellen. Wrangler anmelden, D1, KV, R2, Queues und Routen prüfen. SSG verwendet Pages und DNS. Website und Administratorkonto im Projekt einrichten. Studio speichert das Passwort nicht. Nach einem Neustart das Projekt erneut öffnen und die Bereitstellung fortsetzen. Worker und D1 werden anhand von Belegen geprüft. Unveränderte Komponenten werden übersprungen. Externe Änderungen bleiben erhalten. Für Pages erneut CMS-Zugriff erlauben. Separat bestätigter SQLite-Import umfasst Seiten öffentlicher Module mit Entwürfen, Sprachen, SEO und öffentliche eigene Daten. Beim Veröffentlichen aller Worker wird der Import nach der Einrichtung automatisch fortgesetzt. Fehlende öffentliche Modelle und kompatible Felder werden ergänzt, Einträge werden feldweise zusammengeführt. Öffentliche Modelle, Felder und Einträge werden in beide Richtungen synchronisiert. Bei Konflikten Definitionen vergleichen und eine Version wählen. Das Entfernen von Definitionen erfordert eine Bestätigung. Vorhandene Daten bleiben geschützt. Bei Typänderungen die Konvertierung prüfen, fehlende Ersatzwerte als JSON eingeben und die Sicherung und Konvertierung bestätigen. Fehlgeschlagene Schreibvorgänge werden in der betroffenen Datenbank zurückgesetzt. Unter „Feldsicherungen“ die Datenbank auswählen, die Wiederherstellung prüfen und Konflikte bestätigen. Zuvor wird der aktuelle Stand gesichert. Löschen entfernt die unveränderte Kopie. Bei Konflikten wiederherstellen oder das Löschen bestätigen. Im Projekt Konfliktwerte vergleichen, eine Seite wählen oder manuell zusammenführen. Öffentliche Einträge und öffentliche Medien werden über D1 und R2 migriert. Alle Worker und Pages veröffentlichen baut SSG nach CMS-Freigabe und lädt es auf main hoch.

In Version 3 unter `cloudflare` die Felder `accountId`, `origin` (HTTPS), `siteId` und `workers` konfigurieren. Worker-Namen für `web` (SSR mit Service) oder `service` (SSG) und optional `admin` angeben. Profile und Wrangler vorbereiten. Nach der Veröffentlichung CMS-Zugriff bestätigen. Verbindung separat wiederholen und statische Seiten über Pages veröffentlichen.

Prüfe die Ressourcen eines Themes und bestätige das Überschreiben vor der Ausführung. `studio-sitenera assets status "$ASSETS"` · `upload` / `download` / `sync` · `--approve "$APPROVAL"`

```sh
studio file list "$ROOT/resources" --json
studio file stat "$URI" --json
studio file read "$URI" --binary > preview.png
studio file write "$URI" --revision "$REVISION" --sync download --json
studio file write "$URI" --revision "$REVISION" --binary --json < edited.png
studio file write "$URI" --revision "$REVISION" --sync upload --json
```
