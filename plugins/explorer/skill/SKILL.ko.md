---
name: explorer
description: Studio 리소스를 열고 뷰어 선택 및 프로젝트 폴더 인식을 점검한다.
---

# 리소스

1. 경로나 studio://file URI 전체를 따옴표로 감싼다. `studio file stat "URI" --json`으로 실제 유형을, `studio extension resolve "URI" --json`으로 처리할 확장을 확인한다. 폴더도 하나의 리소스로 열릴 수 있다.
2. `studio open "URI" --verify --json`으로 연다. 기본값을 바꾸기 전에 임시 선택을 확인하고 보호된 뷰어 제한을 지킨다. Studio 탭이 연결된 경우에만 `--verify`를 사용한다.
3. 최근 목록이나 즐겨찾기에서 항목만 제거하고 원본을 보존한다.
