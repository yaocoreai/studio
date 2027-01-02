---
name: privacy-contract
description: 通过 studio contract providers privacy.encrypt 查看可选实现。
---

# 隐私契约

查询契约和应用状态时，保持一个终端运行 `stu .`，在另一个终端的同一目录执行查询。

通过 studio contract providers privacy.encrypt 查看可选实现。

批量操作前逐项核对提供者和目标资源的能力。跳过不支持的文件，写入前单独确认。

```sh
stu contract info privacy.resource
stu contract providers privacy.encrypt
stu contract providers privacy.decrypt
```
