---
name: studio-workbench
description: ユーザーが Studio でファイルやフォルダーの表示を求めたときに、既存のワークベンチを使って結果を確認します。
---

# ワークベンチ操作

ルートで `studio status --json` を実行し、複数のインスタンスがある場合は `-p PORT` で指定します。保存後に `studio open --json "docs/report.md" "docs/images"` を実行します。相対パスは最大 64 件で、最後の有効な対象がアクティブになります。起動の許可がある場合のみ `--start` を使います。opened と focused のみタブが確認済みです。未確認や拒否を報告し、保護や下書きを尊重します。

macOS では依頼時のみ `studio app install` を実行します。初回や既定のフォルダがない場合は保存先を選択します。`studio` で追加し、サイドバーで手動で切り替えます。テストには `--no-open` を使います。

`studio app start --window -w .` は WebKit、`--browser` はブラウザで開きます。`studio app status` の URL は独立したページを開きます。
