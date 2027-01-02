---
name: files
description: 按版本编辑 Studio 文本文件和选区，保留未选中的内容。
---

# 文件

用相对 Markdown 链接引用已有文件，如 `../规则.cx/战斗.mdx#伤害`。指向 CX 目录打开画布，指向 MX 目录按语言打开文档。

1. 用 `studio file read "URI" --json` 读取，保留完整片段和版本。行范围含首尾，UTF-16 列从 1 起算且不含结束列。
2. 仅将替换内容通过标准输入传给 `studio file write "URI" --revision TOKEN`，保留换行格式。冲突时重读并合并。选区写入被拒后禁止改写整份文件。
3. 按新长度调整结束位置，回读改动范围并核对相邻文字。
