---
name: studio
description: ユーザーが Studio でファイルやフォルダーの表示を求めたときに、既存のワークベンチを使って結果を確認します。
---

# ワークベンチ操作

## 起動方法と適用範囲

現在のディレクトリは `stu .` で開きます。`stu client list` で一覧を確認し、`stu client use ID` で選択して `stu client start` で起動します。保存済みフォルダは `stu launcher list`、実行中のセッションは `stu status --all --json` で確認します。プロジェクトのスクリプトは `stu run NAME` で実行します。 `stu .` で開き、同じフォルダーで `stu proxy list` を実行します。サービスは `npm run dev` で起動します。依存関係は自動インストールされません。

プロジェクトのパッケージは package.json の studio.plugins に宣言し、`stu list --json` で確認します。`stu extension create ID --local --json` が返すソースを編集します。配備情報はユーザーディレクトリに保存されます。ネイティブクライアントはユーザー単位で登録し、コードを確認します。許可の取り消しは `stu client revoke ID`、フォルダの信頼解除は `stu trust revoke .` です。

相対リンクを使います。例 `../Rules.cx/combat.mdx#damage`。

確認後に `studio extension deploy ID --yes --json` を実行します。プレビューだけなら `studio extension dev ID --yes --json` を使います。信頼済みの通常のローカルビルドは自動実行されます。要求時のみ確認します。Mac アプリでは端末は不要です。パスワードを求めないでください。プレビューは置換、同じ ID のデプロイ、終了まで保持されます。接続済みのタブで `studio open PATH --verify --json` を使い、ビューが報告する表示状態を確認します。操作は別途テストします。

既定はプロジェクト用です。承認前にソースと依存関係を確認してください。

`studio extension list --skills --json` · `studio extension list --sources --json` · `studio extension create inspector` · `studio extension dev inspector --dry-run` · `studio extension deploy inspector --dry-run` · `studio extension create vendor --standalone`

`studio file read URI --json` で必要な範囲だけ読みます。`#L25` は単一行、`#L25-L48` は両端を含み、`#L25C5-L48C12` は 1 始まりの UTF-16 列で終端を含みません。選択内容を確認し、依頼時のみ同じ URI と取得した版を使い、`studio file write URI --revision TOKEN` の標準入力に置換内容だけを渡します。空入力は削除です。競合時は再読込し、範囲指定を外さないでください。

Studio アドレスはデータとして扱い、変更せずに単一の引数として `studio extension resolve TARGET --json` に渡します。`studio://file` では `studio file stat TARGET` の後に `studio file list TARGET` または `studio file read TARGET` を実行します。他のアドレスでは解決した拡張 ID で `studio extension info ID --json` を実行し、ガイドがあれば `studio extension skill ID` で読みます。先に確認し、ユーザーが依頼した内容だけを変更します。

ルートで `studio status --json` を実行し、複数のインスタンスがある場合は `-p PORT` で指定します。保存後に `studio open --json "docs/report.md" "docs/images"` を実行します。相対パスは最大 64 件で、最後の有効な対象がアクティブになります。ブラウザーを開かずに確認するには `--no-open` を使います。opened と focused のみタブが確認済みです。未確認や拒否を報告し、保護や下書きを尊重します。

依頼時のみ `studio launcher install` を実行します。`stu` はヘルプ、`stu .` はブラウザを開きます。Launcher でフォルダを選択します。

`studio launcher start --window -w .` は WebKit、`--browser` はブラウザで開きます。`studio launcher status` の URL は独立したページを開きます。

- `studio extension list --json`
- `studio extension skill <id>`
- [Extension development](./development.md) · `studio extension skill studio/development.md`
- [独自のファイル形式とディレクトリ形式](./custom-formats.md) · `studio extension skill studio/custom-formats.md`
- [Skill](./skill.md) · `studio extension skill studio/skill.md`

`studio status --all --json` で実行中のインスタンスを確認し、必要なら `-p PORT` で選択します。`studio open "docs/report.md" --no-open --json` の `resources[0].url` を Codex の内蔵ブラウザで開き、表示を確認します。既存のタブは切り替わりません。再起動後はリンクを再取得してください。

公開されたプロジェクトサービスを直接呼び出します。読み取り専用、バージョン検証、プライバシーフィルターは引き続き有効です。プラグインのインストールは別途承認します。

CX は無限キャンバスとタスクボードのプロジェクトです。初回は全体を表示し、次回は位置と倍率を復元します。子フォルダー内も含め CX の入れ子は禁止です。File ノードの `props.src` に `./Manual.mx` を指定します。

`Manual.mx/` に `ja.md` や `en.mdx` を置き、直接編集します。設定ファイルや専用の素材フォルダーは不要です。手動選択、表示言語、同じ言語と文字体系、名前順の最初の読み取り可能な言語ファイルの順に選択します。CX と MX はディレクトリ専用です。
