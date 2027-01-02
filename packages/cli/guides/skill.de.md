# Skill

Mit `skill` in package.json lässt sich der Leitfaden bei Bedarf abrufen. Mit `"proactiveSkill": true` erscheint unter KI-Fähigkeiten ein Schalter. Nutzer entscheiden, ob die Zusammenfassung in die Projektanweisungen aufgenommen wird.

Den Leitfaden in package.json und verlinkte Dateien in resources eintragen. Die Einstellung im Workbench-Menü dient nur der KI-Erkennung.

```json
{
  "name": "studio-plugin-vendor",
  "version": "1.0.0",
  "studio": {
    "type": "plugin",
    "id": "vendor",
    "apiVersion": 1,
    "skill": "skill/SKILL.md",
    "resources": [
      "skill/theme.md"
    ]
  }
}
```

`skill/SKILL.md` → `./theme.md`

```sh
studio extension build vendor
studio extension verify vendor
studio extension pack vendor
studio extension install ./vendor-1.0.0.tgz --local --dry-run
```

Im übergeordneten Verzeichnis von vendor ausführen. Das Archiv entsteht im aktuellen Verzeichnis. Den Plan prüfen und das Paket vor dem Abruf der Anleitungen im lokalen Terminal installieren und bei Bedarf autorisieren.

```sh
studio extension install ./vendor-1.0.0.tgz --local --yes
studio extension skill vendor
studio extension skill vendor/theme.md
```
