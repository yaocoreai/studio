# 画布与看板

新工程的 canvas.json 用 Program 节点展示入口。调整布局只改目标节点的位置和尺寸，保留 id、组件与 props。节点 ID 唯一，宽高为正，检查窄屏下的滚动和遮挡。

```json
{"version":1,"nodes":[{"id":"entry","title":"方案","component":"Program","props":{},"x":32,"y":32,"width":520,"height":320}]}
```

.studio-board.json 示例包含一张待处理卡片。新建空板时将 cards 设为 []。

```json
{"version":1,"columns":[{"id":"todo","name":"todo","color":"#717f96","done":false},{"id":"in-progress","name":"in-progress","color":"#315dda","done":false},{"id":"done","name":"done","color":"#278059","done":true}],"cards":[{"id":"task-1","title":"核对方案","column":"todo","notes":"","files":[]}]}
```

移动任务时把 column 改为目标列的字符串 ID。保留卡片 ID、附件、备注和扩展字段。列固定，不可增删或改名。不要因移动单张卡片改写整个工程状态。
