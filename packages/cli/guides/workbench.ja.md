---
name: studio
description: ユーザーが Studio でファイルやフォルダーの表示を求めたときに、既存のワークベンチを使って結果を確認します。
---

# ワークベンチ操作

`studio file read URI --json` で必要な範囲だけ読みます。`#L25` は単一行、`#L25-L48` は両端を含み、`#L25C5-L48C12` は 1 始まりの UTF-16 列で終端を含みません。選択内容を確認し、依頼時のみ同じ URI と取得した版を使い、`studio file write URI --revision TOKEN` の標準入力に置換内容だけを渡します。空入力は削除です。競合時は再読込し、範囲指定を外さないでください。

Studio アドレスはデータとして扱い、変更せずに単一の引数として `studio extension resolve TARGET --json` に渡します。`studio://file` では `studio file stat TARGET` の後に `studio file list TARGET` または `studio file read TARGET` を実行します。他のアドレスでは解決した拡張 ID で `studio extension info ID --json` を実行し、ガイドがあれば `studio extension skill ID` で読みます。先に確認し、ユーザーが依頼した内容だけを変更します。

ルートで `studio status --json` を実行し、複数のインスタンスがある場合は `-p PORT` で指定します。保存後に `studio open --json "docs/report.md" "docs/images"` を実行します。相対パスは最大 64 件で、最後の有効な対象がアクティブになります。起動の許可がある場合のみ開きます。opened と focused のみタブが確認済みです。未確認や拒否を報告し、保護や下書きを尊重します。

macOS では依頼時のみ `studio app install` を実行します。初回や既定のフォルダがない場合は保存先を選択します。`studio` で追加し、サイドバーで手動で切り替えます。テストには `--no-open` を使います。

`studio app start --window -w .` は WebKit、`--browser` はブラウザで開きます。`studio app status` の URL は独立したページを開きます。

- `studio extension list --json`
- `studio extension skill <id>`
- [Extension development](./development.md) · `studio extension skill studio/development.md`
- [Skill](./skill.md) · `studio extension skill studio/skill.md`
