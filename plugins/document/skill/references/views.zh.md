# 画布与看板

在资源管理器或 AI 文档的文件树中，按 ⌘/Ctrl 点选、Shift 连选、⌘/Ctrl+Shift 追加范围。⌘/Ctrl+A 选择展开分支中的可选项，Esc 取消多选。右键选中项进行批量操作。拖到同一棵树的目录默认移动，按 Option/Ctrl 或跨树拖动默认复制。拖到画布可排列文件，外部文件需先确认复制到 AI 工程。

新工程的 index.json → canvas 用 Program 节点展示入口。调整布局只改目标节点的位置和尺寸，保留 id、组件与 props。节点 ID 唯一，宽高为正，检查窄屏下的滚动和遮挡。

```json
{"nodes":[{"id":"entry","title":"方案","component":"Program","props":{},"x":32,"y":32,"width":520,"height":320}],"lines":[]}
```

index.json → board 示例包含一张待处理卡片。新建空板时将 cards 设为 []。

```json
{"columns":[{"id":"todo","name":"todo","color":"#717f96","done":false},{"id":"in-progress","name":"in-progress","color":"#315dda","done":false},{"id":"done","name":"done","color":"#278059","done":true}],"cards":[{"id":"task-1","title":"核对方案","column":"todo","notes":"","files":[]}]}
```

移动任务时把 column 改为目标列的字符串 ID。保留卡片 ID、附件、备注和扩展字段。列固定，不可增删或改名。不要因移动单张卡片改写整个工程状态。
