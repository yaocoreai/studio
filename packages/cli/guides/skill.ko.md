# Skill

package.json에서 `skill`로 가이드를 선언합니다. `"proactiveSkill": true`를 추가하면 AI 스킬에 스위치가 표시되며 사용자가 프로젝트 지침에 요약을 포함할지 선택할 수 있습니다.

package.json에 가이드를 선언하고 링크된 문서를 resources에 추가하세요. 워크벤치 설정은 AI 자동 탐색에만 사용합니다.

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

vendor의 상위 디렉터리에서 실행하세요. 현재 디렉터리에 생성된 패키지의 설치 계획을 확인하고 로컬 터미널에서 설치와 인증을 마친 후 안내서를 읽으세요.

```sh
studio extension install ./vendor-1.0.0.tgz --local --yes
studio extension skill vendor
studio extension skill vendor/theme.md
```
