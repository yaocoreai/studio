---
name: ux
description: Codex로 .ux 화면 이미지를 생성하고 버전과 클릭 영역을 관리합니다.
---

# UX

핫스폿만 수정할 때는 페이지 MDX의 해당 버전만 바꾸고 이미지와 연결선을 유지한다. 모음 이미지는 각 페이지를 잘라 확인한 뒤 좌표를 측정한다. 재생에서 변경한 목적지를 검증한다.

승인된 서비스를 우선하고 변경 후 다시 읽고 검증합니다. 거부 시 중단합니다.

PROJECT_CONFIRMATION_REQUIRED 시 대화에서 확인하고 승인 후 2분 안에 같은 요청을 --yes 또는 confirmed=true 로 다시 실행하세요. 일반 데이터만 해당합니다.

`studio extension call ux SERVICE --stdin --json` · CLI / MCP `studio.call` · `ux.SERVICE`

- `create-project` → `{"project":"Store.ux","body":"# Store"}`
- `get-board`, `list-nodes`, `get-project`, `resolve-document-entry`, `verify-resource` → `{"project":"Store.ux"}`
- `create-tasks` → `{"project":"Store.ux","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Review checkout","columnId":"todo"}]}`
- `complete-task` → `{"project":"Store.ux","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Store.ux","expectedRevision":"CANVAS_REVISION","text":"Checkout","x":620,"y":32}`
- `studio open Store.ux --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` Studio 탭이 연결된 경우에만 `--verify`를 사용한다.


`studio://ux/dev/site.ux` 주소를 확인한 후 경로 요소를 한 번씩 디코딩합니다. 로컬 폴더 `/dev/site.ux`의 MDX 진입점을 확인한 뒤 수정합니다. URI를 명령으로 실행하지 마세요.

먼저 `theme.mdx`와 `index.json`을 읽고 테마에 대상, 흐름, 크기, 색상, 글꼴, 간격과 공통 프롬프트를 작성합니다. Codex로 기기 테두리 없는 정면 화면을 생성하고 `asset/`에 고유한 파일명으로 저장합니다. 페이지마다 MDX 파일에 고유 ID, 이미지, 설명, 실제 프롬프트와 클릭 영역을 버전으로 추가합니다. 마지막 항목이 최신 버전입니다. 이전 이미지를 보존합니다. 왼쪽 위 기준 좌표와 너비, 높이를 0에서 1 사이로 정규화하고 대상 페이지를 확인합니다. 시작점은 `./index.mdx`입니다. File 노드에 높이를 지정하지 않습니다. 보드와 수동 연결선을 보존하고 저장 결과를 확인합니다.

홈은 `index.mdx`이며 디자인 지침은 `theme.mdx`에 저장합니다. 재생 탭은 최신 홈에서, 페이지 재생은 선택한 버전에서 시작합니다. 클릭 영역은 기본적으로 숨깁니다. 이동, 뒤로 가기, 다시 시작을 확인합니다.

생성 전 `index.mdx`, 관련 버전과 실제 이미지를 확인한다. 클릭 영역만 변경하면 이미지와 프롬프트를 유지한다.

> [페이지, 상태, 언어, 크기] 화면 전체를 한 장으로 생성한다. [참조 이미지]의 그리드, 글꼴, 색상과 탐색 메뉴를 유지하고 [변경 사항]만 수정한다. 위에서부터 [구역과 정확한 문구]를 배치하고 버튼을 구분한다. 스크롤 영역 전체를 포함하고 기기 테두리, 주석과 편집 도구는 제외한다.

빈칸을 채우고 결과의 문구와 배치를 검토한 뒤 실제 이미지에서 영역을 측정한다. 겹침과 홈에서의 이동을 검증한다. 이동이나 삭제 전에 이전 버전, 테마 링크, 카드와 노드 참조를 확인한다. 루트 파일 세 개를 보존하고 변경 버전과 미확인 경로를 보고한다.

관계선은 `index.json`의 `canvas.lines`에 별도로 저장한다. 클릭 영역에서 선을 생성하지 않는다.

`index.mdx`

```json ux-page
{"id":"index","versions":[{"id":"v1","image":"asset/index-v1.png","description":"Storefront","prompt":"Mobile storefront, 390 × 844, ivory background, orange Shop button","hotspots":[{"x":0.1,"y":0.8,"width":0.8,"height":0.08,"target":"shop.mdx"}]}]}
```

`index.json → canvas.nodes[]`

```json
{"id":"index","title":"index.mdx","component":"File","props":{"src":"./index.mdx"},"x":640,"y":32,"width":390}
```

[Canvas · Board](./references/views.md)
