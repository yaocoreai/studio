---
name: layout
description: Studio のナビゲーション、言語、テーマ、AI ガイドの設定を調べる。
---

# レイアウト

1. 表示が欠けたら設定でレイアウトと提供元を確認し、`studio extension list --json` で無効化や同名の上書きを調べる。
2. `studio extension list --skills --json` とワークベンチと各拡張機能の個別設定を照合する。自動検出が無効でも `studio extension skill ID` で直接読める。
3. 言語とテーマは設定で変更し、元のウィンドウで確認する。自動検出やネイティブ実行を勝手に有効化しない。
