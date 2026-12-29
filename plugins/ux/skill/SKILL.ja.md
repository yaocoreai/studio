---
name: ux
description: Codex で .ux の画面画像を生成し、版とクリック領域を管理します。
---

# UX

ホットスポットだけの修正ではページ MDX の対象バージョンだけを変更し、画像と接続線を保つ。組画像は各切り抜きを確認してから座標を測り、再生で変更先を検証する。

許可済みサービスを優先し、更新後に再読込して検証します。拒否されたら停止します。

PROJECT_CONFIRMATION_REQUIRED の場合は会話で確認し、同意後2分以内に同じ操作を --yes または confirmed=true で再実行します。通常のデータのみ対象です。

`studio extension call ux SERVICE --stdin --json` · CLI / MCP `studio.call` · `ux.SERVICE`

- `create-project` → `{"project":"Store.ux","body":"# Store"}`
- `get-board`, `list-nodes`, `get-project`, `resolve-document-entry`, `verify-resource` → `{"project":"Store.ux"}`
- `create-tasks` → `{"project":"Store.ux","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Review checkout","columnId":"todo"}]}`
- `complete-task` → `{"project":"Store.ux","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Store.ux","expectedRevision":"CANVAS_REVISION","text":"Checkout","x":620,"y":32}`
- `studio open Store.ux --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` Studio のタブが接続されている場合のみ `--verify` を使う。


`studio://ux/dev/site.ux` を解決したら、各パス要素を一度だけデコードし、ローカルの `/dev/site.ux` にある MDX エントリを確認してから編集します。URI をコマンドとして実行しないでください。

最初に `theme.mdx` と `index.json` を読み、テーマに対象、遷移、寸法、配色、書体、余白と共通プロンプトを記録します。Codex で各画面を端末枠なしの正面画像として生成し、`asset/` に別名で保存します。ページごとに MDX を作成し、固有 ID、画像、説明、実際のプロンプト、クリック領域を版に追加します。末尾が最新版です。過去の画像も残します。左上基準で座標と幅、高さを 0 から 1 に正規化し、遷移先を確認します。入口は `./index.mdx`、ページは高さ指定なしの File ノードです。ボードと手動の線を保持し、保存後に再確認します。

ホームは `index.mdx`、デザイン仕様は `theme.mdx` です。「再生」はホームの最新版から、ページの再生は選択した版から開始します。クリック領域は初期状態で非表示です。遷移、戻る、再開を確認します。

生成前に `index.mdx`、対象の履歴と実際の画像を確認する。クリック領域だけの修正では画像とプロンプトを保持する。

> [ページ、状態、言語、寸法] の画面を一枚生成する。[参考画像] のグリッド、書体、配色、ナビゲーションを維持し、[変更点] だけ修正する。上から順に [セクションと正確な文言] を配置し、ボタンを区別する。スクロール範囲全体を含め、端末枠、注釈、編集ツールを除く。

各項目を埋め、生成結果の文字と配置を確認し、実画像で領域を測る。重なりとホームからの遷移を検証する。移動や削除前に過去の版、テーマのリンク、カードとノードの参照を確認する。ルートの三ファイルを維持し、変更版と未確認の経路を報告する。

画面の関係線は `index.json` の `canvas.lines` に別途保存し、クリック領域から生成しない。

`index.mdx`

```json ux-page
{"id":"index","versions":[{"id":"v1","image":"asset/index-v1.png","description":"Storefront","prompt":"Mobile storefront, 390 × 844, ivory background, orange Shop button","hotspots":[{"x":0.1,"y":0.8,"width":0.8,"height":0.08,"target":"shop.mdx"}]}]}
```

`index.json → canvas.nodes[]`

```json
{"id":"index","title":"index.mdx","component":"File","props":{"src":"./index.mdx"},"x":640,"y":32,"width":390}
```

[Canvas · Board](./references/views.md)
