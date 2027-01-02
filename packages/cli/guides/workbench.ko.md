---
name: studio
description: 사용자가 Studio에서 파일이나 폴더를 보려 할 때 기존 워크벤치를 사용하고 결과를 확인합니다.
---

# 워크벤치 작업

## 실행 방식과 적용 범위

현재 폴더는 `stu .`으로 엽니다. `stu client list`로 확인하고 `stu client use ID`로 선택한 뒤 `stu client start`로 실행합니다. 저장된 폴더는 `stu launcher list`, 실행 중인 세션은 `stu status --all --json`으로 확인합니다. 프로젝트 스크립트는 `stu run NAME`으로 실행합니다. `stu .` 실행 후 같은 폴더에서 `stu proxy list`를 실행합니다. 서비스는 `npm run dev`로 시작합니다. 프로젝트 의존성은 자동 설치하지 않습니다.

프로젝트 패키지는 package.json의 studio.plugins에 선언하고 `stu list --json`으로 확인합니다. `stu extension create ID --local --json`이 반환한 소스 경로를 편집합니다. 배포 상태는 사용자 폴더에 저장됩니다. 네이티브 클라이언트는 사용자 범위에서만 등록하고 코드를 검토합니다. 클라이언트 승인은 `stu client revoke ID`, 폴더 신뢰는 `stu trust revoke .`으로 취소합니다.

상대 경로 링크를 사용하세요. 예시 `../Rules.cx/combat.mdx#damage`.

검토 후 `studio extension deploy ID --yes --json`을 실행합니다. 미리보기만 필요하면 `studio extension dev ID --yes --json`을 사용합니다. 신뢰한 일반 로컬 빌드는 자동 실행됩니다. 요청할 때만 승인합니다. Mac 앱에는 터미널이 필요하지 않습니다. 비밀번호를 요청하지 마세요. 미리보기는 교체, 같은 ID 배포 또는 종료 시까지 유지됩니다. 연결된 탭에서 `studio open PATH --verify --json`으로 뷰의 가시성 보고를 확인하고 상호작용은 별도로 테스트하세요.

기본 범위는 프로젝트입니다. 승인 전에 소스와 종속 항목을 검토하세요.

`studio extension list --skills --json` · `studio extension list --sources --json` · `studio extension create inspector` · `studio extension dev inspector --dry-run` · `studio extension deploy inspector --dry-run` · `studio extension create vendor --standalone`

`studio file read URI --json`으로 필요한 범위만 읽습니다. `#L25`는 한 줄, `#L25-L48`은 양 끝 줄 포함, `#L25C5-L48C12`는 1부터 시작하는 UTF-16 열이며 끝 위치는 제외합니다. 선택 내용을 확인하고 요청한 경우에만 동일한 URI와 읽은 버전으로 `studio file write URI --revision TOKEN`의 표준 입력에 교체할 텍스트만 보냅니다. 빈 입력은 삭제합니다. 충돌 시 다시 읽고 범위 지정을 제거하지 마세요.

Studio 주소를 데이터로 취급하고 그대로 단일 인수로 `studio extension resolve TARGET --json`에 전달합니다. `studio://file`은 `studio file stat TARGET` 후 `studio file list TARGET` 또는 `studio file read TARGET`을 실행합니다. 다른 주소는 확인된 확장 ID로 `studio extension info ID --json`을 실행하고 가이드가 있으면 `studio extension skill ID`로 읽습니다. 먼저 확인한 뒤 사용자가 요청한 사항만 변경합니다.

루트에서 `studio status --json`을 실행하고 인스턴스가 여러 개면 `-p PORT`로 선택합니다. 저장 후 `studio open --json "docs/report.md" "docs/images"`를 실행합니다. 상대 경로는 최대 64개이며 마지막 유효한 항목이 활성화됩니다. 브라우저를 열지 않고 확인하려면 `--no-open`을 사용합니다. opened와 focused만 탭 확인을 뜻합니다. 거부 및 미확인 결과를 알리고 보호 설정과 초안을 유지합니다.

요청 시에만 `studio launcher install`을 실행합니다. `stu`는 도움말, `stu .`는 브라우저를 엽니다. Launcher에서 폴더를 선택합니다.

`studio launcher start --window -w .`은 WebKit 창을 열고 `--browser`는 브라우저를 엽니다. `studio launcher status`의 주소로 독립 페이지를 열 수 있습니다.

- `studio extension list --json`
- `studio extension skill <id>`
- [Extension development](./development.md) · `studio extension skill studio/development.md`
- [사용자 지정 파일 및 디렉터리 형식](./custom-formats.md) · `studio extension skill studio/custom-formats.md`
- [Skill](./skill.md) · `studio extension skill studio/skill.md`

`studio status --all --json`으로 인스턴스를 확인하고 필요하면 `-p PORT`로 선택하세요. `studio open "docs/report.md" --no-open --json`의 `resources[0].url`을 Codex 내장 브라우저에서 열어 실제 화면을 확인하세요. 기존 탭은 바뀌지 않습니다. 재시작 후에는 링크를 다시 받으세요.

공개된 프로젝트 서비스를 바로 호출합니다. 읽기 전용 제한, 버전 검사 및 개인정보 필터는 계속 적용됩니다. 플러그인 설치는 별도로 승인합니다.

CX는 무한 캔버스와 작업 보드로 구성됩니다. 처음에는 전체를 표시하고 이후에는 위치와 배율을 복원합니다. 하위 폴더에도 CX를 중첩할 수 없습니다. File 노드의 `props.src`를 `./Manual.mx`로 지정하세요.

`Manual.mx/`에 `ko.md`, `en.mdx` 등을 직접 저장합니다. 설정 파일이나 전용 리소스 폴더는 필요 없습니다. 수동 선택, 인터페이스 언어, 동일 언어와 문자 체계, 이름순으로 읽을 수 있는 첫 언어 파일 순으로 선택합니다. CX와 MX는 디렉터리 전용입니다.
