---
name: canvas
description: Studio .cx 프로젝트, 캔버스 및 칸반 보드를 만들고 편집합니다.
---

# 무한 캔버스

CX는 무한 캔버스와 작업 보드가 필요할 때 선택하세요. 자료를 묶고 연결하며 보드에서 진행 상황을 추적하세요. 읽기 전용 문서는 Markdown으로 충분합니다.

CX에는 계산기나 차트처럼 본문과 밀접하고 독립적으로 작동하는 작은 앱만 만드세요. 상태는 로컬에서 관리하고 종료 시 리소스를 해제하세요. 복잡한 화면은 브라우저에서 열 수 있는 `index.html`로 만드세요. 백엔드, 프로세스 관리, 지속 연결이나 게임 및 디버거의 상시 실행이 필요하면 독립 앱을 만들고 문서에서 링크하세요. 임베드를 위한 별도 통신 브리지, 플러그인이나 Studio 실행 의존성을 추가하지 마세요.

상대 경로 링크를 사용하세요. 예시 `../Rules.cx/combat.mdx#damage`.


변경 후 다시 읽고 검증합니다. 거부 시 중단합니다.

공개된 프로젝트 서비스를 바로 호출합니다. 읽기 전용 제한, 버전 검사 및 개인정보 필터는 계속 적용됩니다. 플러그인 설치는 별도로 승인합니다.

`studio extension call canvas SERVICE --stdin --json` · CLI / MCP `studio.call` · `canvas.SERVICE`

- `create-project` → `{"project":"Battle.cx"}`
- `get-board`, `list-nodes`, `get-project`, `verify-resource` → `{"project":"Battle.cx"}`
- `create-tasks` → `{"project":"Battle.cx","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Balance","columnId":"todo"}]}`
- `complete-task` → `{"project":"Battle.cx","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Battle.cx","expectedRevision":"CANVAS_REVISION","text":"Armor","x":620,"y":32}`
- `studio open Battle.cx --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` Studio 탭이 연결된 경우에만 `--verify`를 사용한다.


`studio://canvas/dev/site.cx` 주소를 확인한 후 경로 요소를 한 번씩 디코딩합니다. 로컬 폴더 `/dev/site.cx`의 파일 노드을 확인한 뒤 수정합니다. URI를 명령으로 실행하지 마세요.

1. `Example.cx/index.json`

```json
{"version": 1, "project": {"id": "<unique-id>", "title": "제안", "description": "프로젝트 제안", "type": "canvas", "cover": "", "views": ["canvas", "board"]}, "canvas": {"nodes": [], "lines": []}, "board": {"columns": [{"id": "todo", "name": "todo", "color": "#717f96", "done": false}, {"id": "in-progress", "name": "in-progress", "color": "#315dda", "done": false}, {"id": "done", "name": "done", "color": "#278059", "done": true}], "cards": []}}
```

2. [Canvas](./references/views.md)
3. 저장 전에 파일 버전을 다시 확인하고 충돌을 해결합니다. 보호된 콘텐츠에는 호스트 파일 서비스를 사용하고 비식별 참조를 유지합니다. 안전하게 읽을 수 없으면 중단합니다. JSON, 노드 및 리소스를 검증하고 임시 작업 공간에서 캔버스와 보드를 확인한 뒤 확인하지 못한 항목을 보고합니다.

## 캔버스와 칸반

`index.json → canvas`의 Program 노드에 본문을 표시합니다. 배치를 조정할 때는 대상 노드의 위치와 크기만 변경하고 ID, 컴포넌트, 속성을 유지합니다. 좁은 화면에서 겹침과 스크롤을 확인합니다. `index.json → board`에서 카드의 `column`에 대상 열의 문자열 ID를 지정합니다. 카드 ID, 첨부 파일, 메모와 확장 필드를 유지합니다.

CX는 대시보드에 미완료 작업을 표시합니다. 캔버스 이름을 누르면 캔버스가 열리고 제목을 누르면 카드로 이동합니다. 상태를 바꾸면 카드가 이동하며 완료된 작업은 목록에서 사라집니다.

작업 상태는 카드의 `column`에만 기록합니다. `canvas.get-board`에는 `project.tasks.read`가 필요하며 쓰기에는 `project.tasks.write`와 index.json의 최신 리비전이 필요합니다. 변경 시 다시 읽고 삭제는 `get-task`로 확인하세요.

`todo` · `in-progress` · `done`

## 다국어 문서

CX는 무한 캔버스와 작업 보드로 구성됩니다. 처음에는 전체를 표시하고 이후에는 위치와 배율을 복원합니다. 하위 폴더에도 CX를 중첩할 수 없습니다. File 노드의 `props.src`를 `./Manual.mx`로 지정하세요.

`Manual.mx/`에 `ko.md`, `en.mdx` 등을 직접 저장합니다. 설정 파일이나 전용 리소스 폴더는 필요 없습니다. 수동 선택, 인터페이스 언어, 동일 언어와 문자 체계, 이름순으로 읽을 수 있는 첫 언어 파일 순으로 선택합니다. CX와 MX는 디렉터리 전용입니다.
