---
name: explorer
description: 定位和打开 Studio 资源，排查打开方式，区分工程目录与普通文件。
---

# 资源管理器

1. 保留完整路径或 studio://file 地址并加引号。用 `studio file stat "URI" --json` 查实际类型，`studio extension resolve "URI" --json` 查处理插件。工程目录可以作为单个资源打开。
2. 用 `studio open "URI" --verify --json` 打开指定目标。更改默认方式前先查临时选择。遵守受保护资源的打开限制。 只有已连接 Studio 标签页时才加 `--verify`，否则省略。
3. 清理最近记录或收藏时只移除列表项，保留源文件。
