---
name: explorer
description: Studio のリソースを開き、表示方法やプロジェクトフォルダーの判定を調べる。
---

# リソース

1. パスまたは studio://file URI 全体を引用符で囲む。`studio file stat "URI" --json` で実体、`studio extension resolve "URI" --json` で担当を確認する。フォルダーが一つのリソースとして開く場合がある。
2. `studio open "URI" --verify --json` で開く。既定値を変える前に一時指定を確認し、保護された表示の制限を守る。 Studio のタブが接続されている場合のみ `--verify` を使う。
3. 履歴やお気に入りからは項目だけを外し、ファイルを残す。
