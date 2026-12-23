# Skill

plugin.json에 가이드를 선언하고 링크된 문서를 resources에 추가하세요. 워크벤치 설정은 AI 자동 탐색에만 사용합니다.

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
