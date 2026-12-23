# Skill

plugin.json でガイドを宣言し、リンク先を resources に追加します。ワークベンチの設定は AI の自動検出専用です。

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
