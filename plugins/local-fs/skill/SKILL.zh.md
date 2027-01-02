---
name: local-fs
description: 浏览本地文件，搜索有权限访问的内容。
---

浏览本地文件，搜索有权限访问的内容。

`stu search TERM --content`

在运行中的工作台搜索。遵守每层提供者的搜索策略，遇到拒绝时说明原因，不得通过直接读取磁盘绕过限制。

```sh
stu search TERM --scope docs --content --json
```
