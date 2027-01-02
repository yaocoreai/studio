---
name: canvas
description: Studio の .cx プロジェクト、キャンバス、カンバンを作成・編集します。
---

# 無限キャンバス

CX は無限キャンバスとタスクボードを中心に使います。資料をまとめて線で結び、ボードで進捗を追います。読むだけの文書には Markdown を直接使います。

CX には計算機やグラフなど、本文に密接に関連し自己完結する小さなアプリだけを作成します。状態はローカルで管理し、アンマウント時にリソースを解放します。複雑な表示にはブラウザーで開ける `index.html` を使います。バックエンド、プロセス管理、常時接続、ゲームやデバッガーの常時実行が必要なら独立アプリを作り、文書からリンクします。埋め込みのためだけに通信ブリッジ、専用プラグイン、Studio の起動依存を追加しないでください。

相対リンクを使います。例 `../Rules.cx/combat.mdx#damage`。


更新後に再読込して検証します。拒否されたら停止します。

公開されたプロジェクトサービスを直接呼び出します。読み取り専用、バージョン検証、プライバシーフィルターは引き続き有効です。プラグインのインストールは別途承認します。

`studio extension call canvas SERVICE --stdin --json` · CLI / MCP `studio.call` · `canvas.SERVICE`

- `create-project` → `{"project":"Battle.cx"}`
- `get-board`, `list-nodes`, `get-project`, `verify-resource` → `{"project":"Battle.cx"}`
- `create-tasks` → `{"project":"Battle.cx","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Balance","columnId":"todo"}]}`
- `complete-task` → `{"project":"Battle.cx","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Battle.cx","expectedRevision":"CANVAS_REVISION","text":"Armor","x":620,"y":32}`
- `studio open Battle.cx --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` Studio のタブが接続されている場合のみ `--verify` を使う。


`studio://canvas/dev/site.cx` を解決したら、各パス要素を一度だけデコードし、ローカルの `/dev/site.cx` にある ファイルノードを確認してから編集します。URI をコマンドとして実行しないでください。

1. `Example.cx/index.json`

```json
{"version": 1, "project": {"id": "<unique-id>", "title": "提案", "description": "プロジェクト提案", "type": "canvas", "cover": "", "views": ["canvas", "board"]}, "canvas": {"nodes": [], "lines": []}, "board": {"columns": [{"id": "todo", "name": "todo", "color": "#717f96", "done": false}, {"id": "in-progress", "name": "in-progress", "color": "#315dda", "done": false}, {"id": "done", "name": "done", "color": "#278059", "done": true}], "cards": []}}
```

2. [Canvas](./references/views.md)
3. 保存前にファイルのバージョンを再確認し、競合を解決してください。保護された内容はホストのファイルサービスを使用し、マスキング参照を保持します。安全に読めない場合は停止してください。JSON、ノード、素材を検証し、一時ワークスペースで全ビューを確認して、未確認の箇所を報告します。

## キャンバスとカンバン

`index.json → canvas` の Program ノードに本文を表示します。配置変更時には対象ノードの位置とサイズだけを変更し、ID、コンポーネント、プロパティを保持します。狭い画面で重なりとスクロールを確認します。`index.json → board` ではカードの `column` に移動先の列 ID を文字列で指定します。カードの ID、添付、メモ、拡張項目を維持してください。

CX はダッシュボードに未完了のタスクを表示します。キャンバス名でキャンバスを開き、タイトルでカードに移動します。状態を選ぶとカードが移動し、完了したタスクは一覧から消えます。

状態はカードの `column` に記録します。`canvas.get-board` には `project.tasks.read`、更新には `project.tasks.write` と index.json の最新リビジョンが必要です。変更時に再取得し、削除は `get-task` で確認します。

`todo` · `in-progress` · `done`

## 多言語文書

CX は無限キャンバスとタスクボードのプロジェクトです。初回は全体を表示し、次回は位置と倍率を復元します。子フォルダー内も含め CX の入れ子は禁止です。File ノードの `props.src` に `./Manual.mx` を指定します。

`Manual.mx/` に `ja.md` や `en.mdx` を置き、直接編集します。設定ファイルや専用の素材フォルダーは不要です。手動選択、表示言語、同じ言語と文字体系、名前順の最初の読み取り可能な言語ファイルの順に選択します。CX と MX はディレクトリ専用です。
