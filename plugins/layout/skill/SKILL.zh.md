---
name: layout
description: 排查 Studio 导航缺失、语言、主题和 AI 指南设置。
---

# 布局

1. 导航缺项时，在设置中检查当前布局和提供该视图的插件。用 `studio extension list --json` 检查停用和同名覆盖。
2. 指南缺失时，用 `studio extension list --skills --json` 对照工作台与各插件的独立勾选状态。直接查询 `studio extension skill ID` 无需开启发现。
3. 在设置中调整语言和主题，回到原窗口核对。不要顺带开启发现或授权原生代码。
