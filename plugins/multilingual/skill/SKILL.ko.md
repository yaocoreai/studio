---
name: multilingual
description: .mx 폴더에서 언어별 Markdown 또는 MDX 파일을 편집합니다.
---

# 다국어 문서

.mx 폴더에서 언어별 Markdown 또는 MDX 파일을 편집합니다.

`Guide.mx/en.md` · `Guide.mx/zh-CN.mdx`

`studio extension resolve Guide.mx --json`

## ResourceView · CX / MX

CX에는 index.json만 필요하며 자료는 File 노드로 추가합니다. MX는 본문 도구 모음에서 언어를 선택하고 자동 선택으로 돌아가면 설정을 지웁니다. 링크와 저장에는 실제 파일 경로를 사용합니다. 두 플러그인은 독립적입니다. 사용자 정의 뷰는 viewerCapabilities.embed 및 ResourceView의 container, item, presentation.selector, onSelectOption을 사용합니다. inlineToolbar를 선언하면 저장하지 않은 변경 사항을 처리한 후 returnViewResult를 호출합니다. 예제는 tests/fixtures/variant-view에 있습니다.
