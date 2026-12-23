---
name: studio
description: 사용자가 Studio에서 파일이나 폴더를 보려 할 때 기존 워크벤치를 사용하고 결과를 확인합니다.
---

# 워크벤치 작업

`studio file read URI --json`으로 필요한 범위만 읽습니다. `#L25`는 한 줄, `#L25-L48`은 양 끝 줄 포함, `#L25C5-L48C12`는 1부터 시작하는 UTF-16 열이며 끝 위치는 제외합니다. 선택 내용을 확인하고 요청한 경우에만 동일한 URI와 읽은 버전으로 `studio file write URI --revision TOKEN`의 표준 입력에 교체할 텍스트만 보냅니다. 빈 입력은 삭제합니다. 충돌 시 다시 읽고 범위 지정을 제거하지 마세요.

Studio 주소를 데이터로 취급하고 그대로 단일 인수로 `studio extension resolve TARGET --json`에 전달합니다. `studio://file`은 `studio file stat TARGET` 후 `studio file list TARGET` 또는 `studio file read TARGET`을 실행합니다. 다른 주소는 확인된 확장 ID로 `studio extension info ID --json`을 실행하고 가이드가 있으면 `studio extension skill ID`로 읽습니다. 먼저 확인한 뒤 사용자가 요청한 사항만 변경합니다.

루트에서 `studio status --json`을 실행하고 인스턴스가 여러 개면 `-p PORT`로 선택합니다. 저장 후 `studio open --json "docs/report.md" "docs/images"`를 실행합니다. 상대 경로는 최대 64개이며 마지막 유효한 항목이 활성화됩니다. 시작 권한이 있을 때만 엽니다. opened와 focused만 탭 확인을 뜻합니다. 거부 및 미확인 결과를 알리고 보호 설정과 초안을 유지합니다.

macOS에서 요청 시에만 `studio app install`을 실행하세요. 처음 실행하거나 기본 폴더가 없으면 폴더를 선택하세요. `studio`로 추가하고 사이드바에서 직접 전환하세요. 테스트에는 `--no-open`을 사용하세요.

`studio app start --window -w .`은 WebKit 창을 열고 `--browser`는 브라우저를 엽니다. `studio app status`의 주소로 독립 페이지를 열 수 있습니다.

- `studio extension list --json`
- `studio extension skill <id>`
- [Extension development](./development.md) · `studio extension skill studio/development.md`
- [Skill](./skill.md) · `studio extension skill studio/skill.md`
