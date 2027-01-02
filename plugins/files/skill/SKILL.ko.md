---
name: files
description: Studio 텍스트 파일과 선택 영역을 리비전 확인 후 편집한다.
---

# 파일

상대 경로 링크를 사용하세요. 예시 `../Rules.cx/combat.mdx#damage`.

1. `studio file read "URI" --json`으로 읽고 전체 프래그먼트와 리비전을 유지한다. 행은 양 끝을 포함하고 UTF-16 열은 1부터 시작하며 끝 열을 제외한다.
2. 교체 내용만 `studio file write "URI" --revision TOKEN`의 표준 입력으로 보낸다. 줄바꿈을 보존하고 충돌 시 다시 읽고 조정한다. 거부된 선택을 전체 덮어쓰기로 우회하지 않는다.
3. 새 길이에 맞게 끝을 조정하고 변경 범위와 주변 텍스트를 확인한다.
