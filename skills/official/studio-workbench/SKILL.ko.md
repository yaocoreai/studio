---
name: studio-workbench
description: 사용자가 Studio에서 파일이나 폴더를 보려 할 때 기존 워크벤치를 사용하고 결과를 확인합니다.
---

# 워크벤치 작업

루트에서 `studio status --json`을 실행하고 인스턴스가 여러 개면 `-p PORT`로 선택합니다. 저장 후 `studio open --json "docs/report.md" "docs/images"`를 실행합니다. 상대 경로는 최대 64개이며 마지막 유효한 항목이 활성화됩니다. 시작 권한이 있을 때만 `--start`를 사용합니다. opened와 focused만 탭 확인을 뜻합니다. 거부 및 미확인 결과를 알리고 보호 설정과 초안을 유지합니다.

macOS에서 요청 시에만 `studio app install`을 실행하세요. 처음 실행하거나 기본 폴더가 없으면 폴더를 선택하세요. `studio`로 추가하고 사이드바에서 직접 전환하세요. 테스트에는 `--no-open`을 사용하세요.

`studio app start --window -w .`은 WebKit 창을 열고 `--browser`는 브라우저를 엽니다. `studio app status`의 주소로 독립 페이지를 열 수 있습니다.
