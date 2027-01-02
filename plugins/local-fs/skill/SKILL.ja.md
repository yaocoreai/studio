---
name: local-fs
description: ローカルファイルを閲覧、検索します。
---

ローカルファイルを閲覧、検索します。

`stu search TERM --content`

起動中のワークベンチで検索します。各プロバイダーの検索ポリシーに従い、拒否された場合は報告します。ディスクの直接読み取りで制限を回避しないでください。

```sh
stu search TERM --scope docs --content --json
```
