---
name: local-fs
description: 로컬 파일을 열고 검색하세요.
---

로컬 파일을 열고 검색하세요.

`stu search TERM --content`

실행 중인 워크벤치에서 검색합니다. 각 제공자의 검색 정책을 따르고 거부 사유를 알립니다. 직접 디스크를 읽어 제한을 우회하지 마세요.

```sh
stu search TERM --scope docs --content --json
```
