---
name: sitenera
description: 許可された Sitenera アドレスで既定言語の CMS 項目とページを編集します。
---

# Sitenera

共有された SSR 選択にはソース位置とページの CMS フィールドが含まれます。 `studio-sitenera selection "$ROOT" --json` · `studio file read "$ROOT/selection.json" --json`

binding.writable が真の場合、選択時のリビジョンを指定し、JSON スカラーを標準入力で渡します。曖昧な場合はソースを確認します。 `studio-sitenera edit "$ROOT" --revision "$REV" --json`

画像またはインライン背景画像を置換 (PNG, JPEG, GIF, WebP, AVIF ≤ 8 MiB) `studio-sitenera image "$ROOT" --revision "$REV" --json < photo.png`

ローカルプレビューの「ソースを特定」で Astro 要素とソースを相互に移動できます。リンクのテスト時は解除してください。

「ソースを編集」でファイルツリー、エディター、SSR プレビューを開きます。ローカルに保存すると実行中のプレビューが更新されます。

Codex のアクセス許可、プロセス管理、移行は「詳細オプション」にあります。

Service 接続後に Codex を個別に許可します。チャットで鍵を求めず、取得した URI を保持します。content からモジュールと記事を選択し fields.json または page.json を読みます。完全な JSON 内の指定箇所のみを変更し同じ URI と版で保存し再読します。本番 CMS に反映されます。競合やマスク時は停止します。

```sh
studio file list "$CONTENT_URI" --json
studio file list "$MODULE_URI" --json
studio file list "$ENTRY_URI" --json
studio file read "$URI" --json
studio file write "$URI" --revision "$REVISION" --json < edited.json
studio file read "$URI" --json
```

nextCursor → `studio file list "$MODULE_URI" --cursor "$NEXT_CURSOR" --json`

MCP · studio.call · list / read / write · payload.cursor / payload.text / payload.revision

themes はローカル、remote-themes はサービスの下書きです。snapshot.json は読み取り専用です。テーマの実行と公開は個別に確認してください。

```sh
studio file list "$ROOT/remote-themes" --json
studio-sitenera review "$ROOT" "$THEME" --source "$SOURCE" --webunit "$WEBUNIT" --service "$API"
```

プロジェクト画面でプレビュー、ビルド、Pages 公開ができます。非公開のネイティブサービスは画面専用です。Cloudflare トークンを要求しないでください。

画像やフォントはプロジェクト画面から同期します。バイナリは各 8 MiB、合計 24 MiB までです。状態は未ダウンロード、未アップロード、オンラインです。毎回最新の revision を使用します。

SSR、SSG、Pages では同じテーマのローカル素材を優先し、不足分だけをダウンロードします。下書きにはアップロードしません。

SSR はローカルと Service のコード変更を自動実行し、公開 CMS データも更新します。未送信のローカル変更が優先されます。信頼できるテーマだけをプレビューしてください。

新規プロジェクトは `{"version":3}` の `project.json` だけで開始できます。サイトの作成、接続、ZIP 読み込みに対応します。`source/` と `themes/` は必要時に作成し、`sync.json` に一致したファイルのハッシュを記録します。

「ソースを準備」は既存の source/ を優先します。確認後にのみ HTTPS で複製し、スクリプトなしで npm 依存関係を追加します。既存ファイルは保持されます。

ローカルの起動、停止、再起動、ログ確認に対応。接続時はオンライン Service を使用し、公開 API から本番データが変更される場合があります。`service.mode=local` は Web + Service（動的ポート）を起動し、ローカル DB を移行する場合があります。`admin.mode=local` は Admin（独立した動的ポート）を有効にします。

「DB を初期化」で SQLite に移行を適用します。事前にバックアップしてください。Web を起動し、プロジェクト内で localhost のサイトと管理者を設定します。 source/.env.standalone が必要です。Web の終了時はローカル Admin も停止し、再起動時には維持します。

自動設定は `workers` を省略し、`cloudflare.accountId` と `cloudflare.domain` を保存します。Wrangler にログインし、D1、KV、R2、Queues、ルート（SSG は Pages と DNS も）を確認します。プロジェクト内でサイトと管理者を設定後、別途確認して SQLite から公開モジュールの下書きを含むページ、翻訳、SEO、公開カスタムデータを移行できます。 全 Worker の公開では 初期設定後に移行を自動再開し、不足する公開モデルと互換性のある項目を追加します。既存のレコードはフィールドごとに統合し、公開モデル、フィールド、項目を双方向に同期します。競合時は定義を比較して選択します。定義の削除には確認が必要です。既存のデータは保護されます。 型を変更するときはプレビューで確認し、必要な代替値を JSON で入力してバックアップと変換を確定します。書き込み失敗時は対象データベースでロールバックします。 「フィールド移行のバックアップ」で対象を選び、復元結果と競合を確認します。復元前の状態も保存されます。削除は未変更の相手側に反映され、競合時は復元か削除を選びます。競合時はプロジェクトで比較し、一方を選択するか手動で統合します。公開レコードと公開メディアを D1 と R2 に移行します。パスワードは保存しません。再起動後はプロジェクトを開き、デプロイを再開します。変更のない部分をスキップしてオンラインの変更を保持します。Worker と D1 の記録を照合し、Pages には CMS へのアクセスを再度許可します。全 Worker と Pages の公開では CMS 認証後に SSG を生成し main に公開します。

バージョン 3 の `cloudflare` に `accountId`、HTTPS の `origin`、`siteId`、`workers` を設定します。Worker 名は SSR なら `web`、SSG なら `service`、管理画面は `admin` です。プロファイルと Wrangler を準備し、公開後 CMS を認証します。再接続と Pages の公開は個別に実行できます。

同じテーマのリソースを確認し、上書きの承認後に実行します。 `studio-sitenera assets status "$ASSETS"` · `upload` / `download` / `sync` · `--approve "$APPROVAL"`

```sh
studio file list "$ROOT/resources" --json
studio file stat "$URI" --json
studio file read "$URI" --binary > preview.png
studio file write "$URI" --revision "$REVISION" --sync download --json
studio file write "$URI" --revision "$REVISION" --binary --json < edited.png
studio file write "$URI" --revision "$REVISION" --sync upload --json
```
