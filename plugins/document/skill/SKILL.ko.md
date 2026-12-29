---
name: document
description: Studio .ax 프로젝트, 캔버스 및 칸반 보드를 만들고 편집합니다.
---

# 대화형 문서

본문은 `resolve-document-entry`로 진입점을 확인하고 대상 MDX만 수정한다. 배치는 `list-nodes`, 작업은 `get-board`를 먼저 읽고 변경할 필요가 없는 항목과 ID를 유지한다。

승인된 서비스를 우선하고 변경 후 다시 읽고 검증합니다. 거부 시 중단합니다.

PROJECT_CONFIRMATION_REQUIRED 시 대화에서 확인하고 승인 후 2분 안에 같은 요청을 --yes 또는 confirmed=true 로 다시 실행하세요. 일반 데이터만 해당합니다.

`studio extension call document SERVICE --stdin --json` · CLI / MCP `studio.call` · `document.SERVICE`

- `create-project` → `{"project":"Battle.ax","body":"# Battle"}`
- `get-board`, `list-nodes`, `get-project`, `resolve-document-entry`, `verify-resource` → `{"project":"Battle.ax"}`
- `create-tasks` → `{"project":"Battle.ax","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Balance","columnId":"todo"}]}`
- `complete-task` → `{"project":"Battle.ax","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Battle.ax","expectedRevision":"CANVAS_REVISION","text":"Armor","x":620,"y":32}`
- `studio open Battle.ax --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` Studio 탭이 연결된 경우에만 `--verify`를 사용한다.


`studio://document/dev/site.ax` 주소를 확인한 후 경로 요소를 한 번씩 디코딩합니다. 로컬 폴더 `/dev/site.ax`의 MDX 진입점을 확인한 뒤 수정합니다. URI를 명령으로 실행하지 마세요.

1. 작업 공간과 대상 `.ax` 폴더를 확인합니다. 기존 프로젝트라면 먼저 `index.json`의 `project.entry`가 가리키는 문서를 엽니다. 사용자 지정 진입점, 알 수 없는 필드 및 리소스 경로를 유지합니다. 본문만 편집할 때는 캔버스와 칸반을 다시 만들지 않습니다.
2. 새 프로젝트는 문서 플러그인의 템플릿을 사용합니다. 직접 만들 때는 사용하지 않는 폴더 이름(예: `Plan.ax`)과 고유 ID를 정하고 예시의 ID를 바꿉니다. 저장용 상태 값은 그대로 유지합니다.

```json
{"version":1,"project":{"id":"<unique-id>","title":"제안","description":"프로젝트 제안","type":"document","entry":"./index.mdx","status":"todo","cover":"","views":["canvas","board"]},"canvas":{"nodes":[{"id":"entry","component":"Program","title":"제안","props":{},"x":32,"y":32,"width":520,"height":320}],"lines":[]},"board":{"columns":[{"id":"todo","name":"todo","color":"#717f96","done":false},{"id":"in-progress","name":"in-progress","color":"#315dda","done":false},{"id":"done","name":"done","color":"#278059","done":true}],"cards":[]}}
```

3. `index.mdx`에 제목, 요약 및 본문을 작성하고 아래 절차대로 캔버스와 칸반을 구성합니다. 프로젝트 내부 리소스만 참조하며 외부 스크립트를 추가하지 않습니다.
4. 저장 전에 파일 버전을 다시 확인하고 충돌을 해결합니다. 보호된 콘텐츠에는 호스트 파일 서비스를 사용하고 비식별 참조를 유지합니다. 안전하게 읽을 수 없으면 중단합니다. JSON, 진입점 및 리소스를 검증하고 임시 작업 공간에서 진입 문서, 캔버스와 보드를 확인한 뒤 확인하지 못한 항목을 보고합니다.

## 캔버스와 칸반

`index.json → canvas`의 Program 노드에 본문을 표시합니다. 배치를 조정할 때는 대상 노드의 위치와 크기만 변경하고 ID, 컴포넌트, 속성을 유지합니다. 좁은 화면에서 겹침과 스크롤을 확인합니다. `index.json → board`에서 카드의 `column`에 대상 열의 문자열 ID를 지정합니다. 카드 ID, 첨부 파일, 메모와 확장 필드를 유지합니다.

프로젝트 상태는 `index.json`의 `project.status`에만 저장하며 생성 양식, 설정 및 카드에서 공유합니다. 작업의 `column`은 고정된 세 열 중 하나입니다. 작업을 이동해도 프로젝트 상태는 바뀌지 않습니다.

`todo` · `in-progress` · `done`

고정 열 ID는 이름과 완료 표시보다 우선합니다. 프로젝트 상태를 인식할 수 없으면 카드와 SDK는 파일을 변경하지 않고 기본값을 표시합니다. 프로젝트 설정을 저장하기 전에 유효한 상태를 선택하세요.

## 다국어 문서

기본 영어 문서 index.mdx 옆에 index-zh.mdx 또는 index-zh-CN.mdx를 추가하세요. 플러그인 설정의 인터페이스 언어 따르기는 기본으로 켜져 있으며 지역 언어, 기본 언어, 원본 순으로 선택합니다. 끄면 원본을 사용합니다. 유효한 플러그인 경로가 index.json의 entry보다 우선합니다. docs/home.mdx에는 docs/home-ko.mdx를 사용하세요. MDX만 지원하며 자동 번역하지 않습니다. 표시된 파일을 편집하고 명시한 경로와 원래 설정을 유지하세요. 캔버스, 보드, 자료를 공유하고 모든 언어를 함께 내보냅니다.

언어 따르기를 끄면 원본이 표시됩니다. 편집 내용을 저장한 뒤 전환하며 직접 연 파일의 경로는 유지됩니다. 자동 선택에는 src 없는 Program 노드를 쓰고 원본은 유지하세요. index-zh-CN.mdx와 index-zh_CN.mdx처럼 같은 언어의 후보가 여러 개면 해당 언어를 건너뜁니다.
