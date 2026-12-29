---
name: document
description: Studio の .ax プロジェクト、キャンバス、カンバンを作成・編集します。
---

# インタラクティブ文書

本文は `resolve-document-entry` で入口を確認し、対象の MDX だけを編集する。配置は `list-nodes`、タスクは `get-board` を先に読み、変更不要の項目と ID を維持する。

許可済みサービスを優先し、更新後に再読込して検証します。拒否されたら停止します。

PROJECT_CONFIRMATION_REQUIRED の場合は会話で確認し、同意後2分以内に同じ操作を --yes または confirmed=true で再実行します。通常のデータのみ対象です。

`studio extension call document SERVICE --stdin --json` · CLI / MCP `studio.call` · `document.SERVICE`

- `create-project` → `{"project":"Battle.ax","body":"# Battle"}`
- `get-board`, `list-nodes`, `get-project`, `resolve-document-entry`, `verify-resource` → `{"project":"Battle.ax"}`
- `create-tasks` → `{"project":"Battle.ax","expectedRevision":"BOARD_REVISION","tasks":[{"title":"Balance","columnId":"todo"}]}`
- `complete-task` → `{"project":"Battle.ax","expectedRevision":"BOARD_REVISION","id":"TASK_ID"}`
- `create-node` → `{"project":"Battle.ax","expectedRevision":"CANVAS_REVISION","text":"Armor","x":620,"y":32}`
- `studio open Battle.ax --verify --json` → `verification.viewer`, `verification.ready`, `verification.diagnostics.valid` Studio のタブが接続されている場合のみ `--verify` を使う。


`studio://document/dev/site.ax` を解決したら、各パス要素を一度だけデコードし、ローカルの `/dev/site.ax` にある MDX エントリを確認してから編集します。URI をコマンドとして実行しないでください。

1. 対象のワークスペースと `.ax` フォルダーを確認します。既存のプロジェクトでは最初に `index.json` の `project.entry` を読み、指定された文書を開きます。独自のエントリーポイント、未知のフィールド、素材のパスを保持してください。本文だけの変更でキャンバスやカンバンを作り直さないでください。
2. 新規作成には文書プラグインのテンプレートを使用します。手動で作成する場合は未使用のフォルダー名（例 `Plan.ax`）と一意の ID を選び、次の例の ID を置き換えます。ステータスは保存形式の値を維持します。

```json
{"version":1,"project":{"id":"<unique-id>","title":"提案","description":"プロジェクト提案","type":"document","entry":"./index.mdx","status":"todo","cover":"","views":["canvas","board"]},"canvas":{"nodes":[{"id":"entry","component":"Program","title":"提案","props":{},"x":32,"y":32,"width":520,"height":320}],"lines":[]},"board":{"columns":[{"id":"todo","name":"todo","color":"#717f96","done":false},{"id":"in-progress","name":"in-progress","color":"#315dda","done":false},{"id":"done","name":"done","color":"#278059","done":true}],"cards":[]}}
```

3. `index.mdx` にタイトル、概要、本文を記述します。キャンバスとカンバンの構成は下記を参照してください。参照先をプロジェクト内に限定し、外部スクリプトは使用しません。
4. 保存前にファイルのバージョンを再確認し、競合を解決してください。保護された内容はホストのファイルサービスを使用し、マスキング参照を保持します。安全に読めない場合は停止してください。JSON、エントリーポイント、素材を検証し、一時ワークスペースで全ビューを確認して、未確認の箇所を報告します。

## キャンバスとカンバン

`index.json → canvas` の Program ノードに本文を表示します。配置変更時には対象ノードの位置とサイズだけを変更し、ID、コンポーネント、プロパティを保持します。狭い画面で重なりとスクロールを確認します。`index.json → board` ではカードの `column` に移動先の列 ID を文字列で指定します。カードの ID、添付、メモ、拡張項目を維持してください。

プロジェクトの状態は `index.json` の `project.status` だけに保存し、作成画面、設定、カードで共有します。タスクの `column` は固定の3列から選びます。移動してもプロジェクトの状態は変わりません。

`todo` · `in-progress` · `done`

固定列の ID は表示名や完了フラグより優先されます。プロジェクトの状態が不明な場合、カードと SDK はファイルを変更せず既定値を表示します。プロジェクト設定を保存する前に有効な状態を選択してください。

## 多言語文書

英語の既定文書 index.mdx と同じ場所に index-zh.mdx または index-zh-CN.mdx を追加します。プラグイン設定の「表示言語に合わせる」は既定でオンです。地域付き言語、基本言語、既定の順で選び、オフでは既定のみを使います。有効なプラグイン設定は index.json の entry に優先します。docs/home.mdx には docs/home-ja.mdx を使います。MDX のみが対象で自動翻訳はありません。表示中のファイルを編集し、明示したパスとマニフェストを維持します。キャンバス、ボード、素材は共通で全言語をまとめて出力します。

追従をオフにすると既定のファイルを使用します。編集中は保存後に切り替わります。手動で開いたファイルのパスは変わりません。 自動選択には src のない Program ノードを使い、既定のファイルを残します。index-zh-CN.mdx と index-zh_CN.mdx のように同じ言語の候補が複数ある場合、その言語はスキップされます。
