# Skill

Den Leitfaden in plugin.json und verlinkte Dateien in resources eintragen. Die Einstellung im Workbench-Menü dient nur der KI-Erkennung.

```json
{"type":"plugin","id":"vendor","apiVersion":1,"version":"1.0.0","skill":"skill/SKILL.md","resources":["skill/theme.md"]}
```

`skill/SKILL.md` → `./theme.md`

```sh
studio extension build vendor
studio extension verify vendor
studio extension pack vendor
studio extension skill vendor
studio extension skill vendor/theme.md
```
