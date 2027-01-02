---
name: sitenera
description: 승인된 Sitenera 주소에서 기본 언어의 CMS 필드와 페이지를 편집합니다.
---

# Sitenera

공유된 SSR 선택에 소스 위치와 페이지 CMS 필드가 포함됩니다. `studio-sitenera selection "$ROOT" --json` · `studio file read "$ROOT/selection.json" --json`

binding.writable이 참이면 선택한 버전과 JSON 스칼라 표준 입력으로 수정합니다. 모호한 경우 소스를 확인합니다. `studio-sitenera edit "$ROOT" --revision "$REV" --json`

이미지 또는 인라인 배경 이미지 교체 (PNG, JPEG, GIF, WebP, AVIF ≤ 8 MiB) `studio-sitenera image "$ROOT" --revision "$REV" --json < photo.png`

로컬 미리보기의 소스 위치 찾기로 Astro 요소와 코드를 연결합니다. 링크를 테스트하려면 끄세요.

소스 편집에서 파일 트리, 편집기 및 SSR 미리보기를 엽니다. 로컬에 저장하면 실행 중인 미리보기가 갱신됩니다.

Codex 접근 권한, 프로세스 관리 및 마이그레이션은 고급 옵션에서 사용할 수 있습니다.

Service 연결 후 Codex 접근을 별도로 허용하세요. 채팅에서 키를 요청하지 마세요. content 아래 모듈과 항목을 선택하고 fields.json 또는 page.json을 읽습니다. 전체 JSON에서 요청한 부분만 수정하고 동일한 URI와 버전으로 저장한 뒤 다시 읽으세요. 운영 CMS에 반영됩니다. 충돌이나 마스킹이 있으면 중지하세요.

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

themes는 로컬 소스이며 remote-themes는 온라인 초안입니다. snapshot.json은 읽기 전용입니다. 실행과 게시 전에 각각 명시적인 승인을 받으세요.

```sh
studio file list "$ROOT/remote-themes" --json
studio-sitenera review "$ROOT" "$THEME" --source "$SOURCE" --webunit "$WEBUNIT" --service "$API"
```

프로젝트에서 미리보기, 빌드 및 Pages 배포를 지원합니다. 비공개 네이티브 서비스는 UI 전용입니다. Cloudflare 토큰을 요청하지 마세요.

이미지와 글꼴은 프로젝트 패널에서 동기화합니다. 바이너리는 파일당 8 MiB, 총 24 MiB까지 지원합니다. 상태는 다운로드 전, 업로드 전, 온라인입니다. 매번 최신 revision을 사용합니다.

SSR, SSG, Pages는 같은 테마의 로컬 리소스를 우선 사용하고 누락된 파일만 다운로드합니다. 초안에 업로드하지 않습니다.

SSR은 로컬 및 Service 코드 변경을 자동 실행하고 게시된 CMS 데이터를 갱신합니다. 로컬 수정 사항을 우선합니다. 신뢰하는 테마만 미리 보세요.

새 프로젝트는 `{"version":3}` 형식의 `project.json`만 필요합니다. 사이트 생성, 연결 또는 ZIP 가져오기를 선택하세요. `source/`와 `themes/`는 필요할 때 만들고 `sync.json`에는 일치한 파일의 해시를 저장합니다.

소스 준비는 로컬 source/를 우선합니다. 확인 후에만 HTTPS 복제 및 스크립트 없는 npm 설치를 진행합니다. 기존 파일을 유지합니다.

로컬 시작, 중지, 재시작 및 로그 조회를 지원합니다. 연결 시 온라인 Service를 사용하며 공개 API로 실제 데이터가 변경될 수 있습니다. `service.mode=local`은 Web + Service(동적 포트)를 실행하며 로컬 DB를 이전할 수 있습니다. `admin.mode=local`은 Admin(별도 동적 포트)을 활성화합니다.

DB 초기화로 로컬 SQLite 마이그레이션을 적용합니다. 먼저 백업하세요. Web을 시작한 후 프로젝트에서 localhost 사이트와 관리자 계정을 설정하세요. source/.env.standalone 파일이 필요합니다. Web 종료 시 로컬 Admin이 중지되며 재시작 시에는 유지됩니다.

자동 배포는 `workers` 없이 `cloudflare.accountId`와 `cloudflare.domain`을 저장합니다. Wrangler 로그인 후 D1, KV, R2, Queues와 경로를 확인하세요. SSG는 Pages와 DNS도 설정합니다. 프로젝트에서 사이트와 관리자를 설정한 후 별도 확인을 거쳐 SQLite에서 공개 모듈 페이지와 초안, 번역, SEO, 공개 사용자 데이터를 이전합니다. 전체 Worker 배포 시 초기 설정이 끝나면 이전을 자동으로 재개합니다. 누락된 공개 모델과 호환 필드를 추가하고 항목을 필드별로 병합합니다. 공개 모델과 필드 및 항목을 양방향으로 동기화합니다. 충돌 시 정의를 비교하여 선택합니다. 정의 삭제는 확인이 필요하며 기존 데이터를 보호합니다. 형식 변경 시 변환 결과를 확인하고 필요한 대체 값을 JSON으로 입력한 후 백업과 변환을 승인하세요. 쓰기 실패 시 대상 데이터베이스에서 롤백됩니다. 필드 이전 백업에서 데이터베이스와 복원 결과를 확인하고 충돌을 처리하세요. 복원 전 상태도 백업됩니다. 삭제 시 변경되지 않은 복사본도 삭제하며 충돌 시 복원 또는 삭제를 선택합니다. 충돌 시 프로젝트에서 비교하여 한쪽을 선택하거나 직접 병합하세요. 공개 항목과 공개 미디어를 D1 및 R2로 이전합니다. 비밀번호는 저장하지 않습니다. 재시작 후 프로젝트를 열어 배포를 재개하세요. 변경되지 않은 부분은 건너뛰고 온라인 변경 사항은 유지합니다. Worker와 D1 기록을 확인하며 Pages에는 CMS 접근을 다시 승인해야 합니다. 전체 Worker와 Pages를 배포하면 CMS 승인 후 SSG를 빌드하여 main에 게시합니다.

버전 3의 `cloudflare`에 `accountId`, HTTPS `origin`, `siteId`, `workers`를 지정합니다. SSR은 `web`, SSG는 `service`, 관리 화면은 `admin`에 Worker 이름을 입력합니다. 프로필과 Wrangler를 준비하고 배포 후 CMS 접근을 승인합니다. 재연결과 Pages 배포는 별도입니다.

같은 테마의 리소스를 확인하고 덮어쓰기를 승인한 후 실행합니다. `studio-sitenera assets status "$ASSETS"` · `upload` / `download` / `sync` · `--approve "$APPROVAL"`

```sh
studio file list "$ROOT/resources" --json
studio file stat "$URI" --json
studio file read "$URI" --binary > preview.png
studio file write "$URI" --revision "$REVISION" --sync download --json
studio file write "$URI" --revision "$REVISION" --binary --json < edited.png
studio file write "$URI" --revision "$REVISION" --sync upload --json
```
