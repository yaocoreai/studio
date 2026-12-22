---
name: studio-skill-dev
description: Studio 스킬과 관련 리소스를 작성하고 검증한 후 패키징합니다.
---

# 스킬 개발

AGENTS.md의 색인에서 작업에 맞는 스킬만 `studio skill show <id>`로 읽습니다. 공개 가능한 설명을 120자 이내로 작성합니다. 선택, 비활성화, 업데이트, 제거 후 현재 프로젝트의 색인과 관리 영역 밖의 원문을 확인합니다. 다른 연결된 프로젝트는 다음 쓰기 가능한 시작 시 색인을 자동으로 갱신합니다. studio init을 다시 실행할 필요가 없습니다.

설정의 스킬 또는 플러그인에서 유형, 출처와 설치 범위를 확인합니다. 유형과 ID가 같으면 비활성 상태에서도 프로젝트 버전이 우선하며 전역 버전은 상세 화면에 표시됩니다. 개별 스킬 상세 화면에서 본문 확인, 연결 및 선택을 진행합니다. 플러그인 전환은 소속 환경에 적용됩니다. 태그는 권한을 부여하지 않습니다.

1. 스킬의 실행 조건과 결과물을 정합니다. 화면이나 호스트 기능이 필요할 때만 플러그인을 추가합니다. 영문 소문자와 하이픈으로 고유 ID를 만듭니다.
2. 패키지 루트에 다음 세 파일을 만들고 ID, 버전 및 설명을 일치시킵니다.

package.json
```json
{"name":"studio-skill-report-review","version":"1.0.0","files":["skill.json","SKILL.md","references","scripts","templates"],"studio":{"type":"skill","manifest":"skill.json"}}
```

skill.json
```json
{"id":"report-review","type":"skill","apiVersion":1,"version":"1.0.0","title":"보고서 검토","description":"집계 기준과 합계를 확인합니다."}
```

SKILL.md
```markdown
---
name: report-review
description: 집계 기준과 합계를 확인합니다.
---

기간과 단위별로 다시 계산하고 차이와 검증할 수 없는 값을 보고합니다.
```

3. 판단 단계와 통과 기준을 설명합니다. `references`에 있는 자료는 상대 경로로 연결하고 반복 계산은 `scripts`, 출력 예시는 `templates`에 둡니다. 입력과 출력, 부작용을 설명합니다. 인증 정보, 실제 데이터 또는 권한 우회 지침을 넣지 않습니다.
4. `npm pack --dry-run`으로 확인 후 `npm pack`을 실행합니다. 임시 HOME과 작업 공간에서 `studio skill install ./package.tgz --local`과 `studio skill list --local`을 실행합니다. 관련 요청과 무관한 요청, 입력 누락, 활성화 및 비활성화를 확인합니다. 외부 AI 도구와 연결하기 전에 별도 승인을 받습니다. 프로젝트 지침을 자동으로 변경하거나 무단 게시하지 않습니다.

## 필요한 기능만 조회

필요할 때만 studio docs service interactive-document.list-tasks --json 명령으로 계약을 확인합니다. 조회로 실행 권한을 얻을 수 없습니다. AGENTS.md에 전체 목록을 넣거나 비공개 경로로 보호된 내용을 읽지 마세요.

## 단축키

설정에서 실제 단축키를 확인하세요. 단축키로 권한이나 확인 절차를 대체하지 마세요.

`studio docs keybindings --json`

기본 단축키는 `primary` 또는 `keys`, 보조 단축키는 `secondary`(예시 `Leader J`)로 선언합니다. 처리기는 한 번만 등록하고 프로젝트의 두 매핑과 접두 키를 확인하세요.
