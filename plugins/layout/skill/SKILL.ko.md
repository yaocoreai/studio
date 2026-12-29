---
name: layout
description: Studio 탐색 항목 누락, 언어, 테마와 AI 가이드 설정을 점검한다.
---

# 레이아웃

1. 설정에서 레이아웃과 화면 제공자를 확인하고 `studio extension list --json`으로 비활성화되거나 가려진 확장을 찾는다.
2. `studio extension list --skills --json` 결과와 워크벤치 및 확장별 선택을 따로 비교한다. 자동 검색 없이도 `studio extension skill ID`로 조회할 수 있다.
3. 설정에서 언어와 테마를 변경하고 원래 창에서 확인한다. 자동 검색이나 네이티브 실행을 임의로 허용하지 않는다.
