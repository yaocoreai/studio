---
name: resource-contract
description: 使用可替换的动作打开和定位资源。
---

# 资源操作

查询契约和应用状态时，保持一个终端运行 `stu .`，在另一个终端的同一目录执行查询。

使用可替换的动作打开和定位资源。

`stu contract providers resource.open` · `stu contract providers resource.reveal`

使用源文档作为相对链接的基准并保留锚点。缺失可选提供者时仅停用依赖它的操作。

```sh
stu resolve TARGET --base URI
stu extension resolve TARGET --json
```
