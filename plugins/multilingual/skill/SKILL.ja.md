---
name: multilingual
description: .mx フォルダーから言語を選択し、Markdown または MDX を編集します。
---

# 多言語ドキュメント

.mx フォルダーから言語を選択し、Markdown または MDX を編集します。

`Guide.mx/en.md` · `Guide.mx/zh-CN.mdx`

`studio extension resolve Guide.mx --json`

## ResourceView · CX / MX

CX は index.json だけで開き、必要な資料を File ノードで追加します。MX は本文のツールバーで言語を選択し、自動選択に戻すと設定を解除します。リンクと保存には実際のファイルパスを使います。両者は独立しています。独自のビューでは viewerCapabilities.embed と ResourceView の container、item、presentation.selector、onSelectOption を使います。inlineToolbar を宣言した場合は未保存の変更を確認してから returnViewResult を呼びます。例は tests/fixtures/variant-view です。
