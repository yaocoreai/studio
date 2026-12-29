# 画布与看板

在资源管理器或 AI 文档的文件树中，按 ⌘/Ctrl 点选、Shift 连选、⌘/Ctrl+Shift 追加范围。⌘/Ctrl+A 选择展开分支中的可选项，Esc 取消多选。右键选中项进行批量操作。拖到同一棵树的目录默认移动，按 Option/Ctrl 或跨树拖动默认复制。拖到画布可排列文件，外部文件需先确认复制到 AI 工程。

UX 使用 `theme.mdx` 记录设计规范。页面使用 File 节点，将 `props.src` 设为 `./index.mdx` 等页面文件。填写宽度，省略高度，画布按当前版本图片的比例计算高度。热区跳转仅保存在对应页面版本内。

```json
{"nodes":[{"id":"index","title":"index.mdx","component":"File","props":{"src":"./index.mdx"},"x":32,"y":32,"width":390}],"lines":[]}
```

index.json → board 示例包含一张待处理卡片。新建空板时将 cards 设为 []。

```json
{"columns":[{"id":"todo","name":"todo","color":"#717f96","done":false},{"id":"in-progress","name":"in-progress","color":"#315dda","done":false},{"id":"done","name":"done","color":"#278059","done":true}],"cards":[{"id":"task-1","title":"核对方案","column":"todo","notes":"","files":[]}]}
```

移动任务时把 column 改为目标列的字符串 ID。保留卡片 ID、附件、备注和扩展字段。列固定，不可增删或改名。不要因移动单张卡片改写整个工程状态。

首页固定为 `index.mdx`，主题规范单独保存在 `theme.mdx`。顶部「播放」从首页最新版开始，窗口「从此页播放」从当前选中的版本开始。「编辑」在原画布窗口内打开 Files 源码编辑器，保存后点「预览」回到所选图片版本。图片和热区直接渲染。新建页面、重命名、文件属性和热区设置使用工作台统一弹出层。热区默认隐藏，可用眼睛图标显示。画布仅展示 `index.json` 的 `canvas.lines` 中独立配置的关系线。返回时恢复本次播放中上一页的版本和滚动位置。框选的热区重叠时会提示。UX 文件树保护三个根文件，移动或删除其他文件前会检查页面各版本、主题链接、画布节点和看板附件的引用。
