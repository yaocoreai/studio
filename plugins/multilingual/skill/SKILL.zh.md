---
name: multilingual
description: 打开 .mx 多语言文档并编辑当前语言的 Markdown 或 MDX 源文件。
---

# 多语言文档

打开 .mx 多语言文档并编辑当前语言的 Markdown 或 MDX 源文件。

`Guide.mx/en.md` · `Guide.mx/zh-CN.mdx`

`studio extension resolve Guide.mx --json`

## ResourceView · CX / MX

CX 只需要 index.json，按需添加 File 节点。MX 自动选择可读版本，交给当前文件查看器打开。语言下拉框位于正文顶部工具栏，选择跟随界面语言可清除本地偏好。相对链接和保存均使用实际的 Markdown 或 MDX 源路径。两个插件可独立停用。

第三方目录插件注册 project.types 和 resource.views，仅在支持嵌入时声明 viewerCapabilities.embed。将文件服务列出的真实子项和父项分别传入 ResourceView 的 item 和 container。提供 presentation（resource、title、instanceId、mode 和包含 label、value、options 的 selector）及 onSelectOption。声明 inlineToolbar 的查看器负责显示选择框，处理未保存修改后调用 returnViewResult。其余查看器由容器提供选择框。保留只读、受保护和禁用状态。完整示例见 tests/fixtures/variant-view。
