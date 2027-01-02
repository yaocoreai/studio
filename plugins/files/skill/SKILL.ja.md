---
name: files
description: Studio のテキストや選択範囲をリビジョン付きで編集する。
---

# ファイル

相対リンクを使います。例 `../Rules.cx/combat.mdx#damage`。

1. `studio file read "URI" --json` で読み、フラグメントとリビジョンを保つ。行は両端を含み、UTF-16 列は 1 始まりで終端を含まない。
2. 置換分だけを `studio file write "URI" --revision TOKEN` の標準入力に渡す。改行を維持し、競合時は再読込して調整する。拒否を全文上書きで回避しない。
3. 新しい長さに終端を合わせ、変更箇所と前後を読み直す。
