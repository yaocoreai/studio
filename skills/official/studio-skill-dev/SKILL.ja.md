---
name: studio-skill-dev
description: Studio スキルと関連リソースの作成、検証、パッケージ化を行います。
---

# スキル開発

AGENTS.md の索引で作業に合うスキルを選び、該当時だけ `studio skill show <id>` を実行します。説明は公開可能な 120 文字以内にします。選択、無効化、更新、削除後は現在のプロジェクトの索引と管理範囲外の原文を確認します。 他の接続済みプロジェクトは次の書き込み可能な起動時に索引を自動更新します。studio init の再実行は不要です。

設定のスキルまたはプラグインから種類、提供元、インストール範囲を確認します。同じ種類と ID なら無効時もプロジェクト版が優先され、グローバル版のバージョンは詳細に表示されます。スキルの本文確認、接続、選択は各詳細画面で行います。プラグインの切り替えは所属環境に適用されます。ラベルは権限を付与しません。

1. 起動条件と成果物を決め、英小文字とハイフンを使う一意の ID を選びます。画面やホスト処理が必要な場合のみプラグインを追加します。
2. パッケージ直下に以下の 3 ファイルを作成します。ID、バージョン、説明を一致させます。

package.json
```json
{"name":"studio-skill-report-review","version":"1.0.0","files":["skill.json","SKILL.md","references","scripts","templates"],"studio":{"type":"skill","manifest":"skill.json"}}
```

skill.json
```json
{"id":"report-review","type":"skill","apiVersion":1,"version":"1.0.0","title":"レポートの確認","description":"集計条件と合計を確認します。"}
```

SKILL.md
```markdown
---
name: report-review
description: 集計条件と合計を確認します。
---

期間と単位ごとに再計算し、差異と検証できない値を報告します。
```

3. 判断手順と合格基準を書き、`references` の資料を相対リンクで参照します。繰り返す計算は `scripts`、出力例は `templates` に置きます。入出力と副作用を説明し、認証情報、実データ、権限を回避する手順を含めないでください。
4. `npm pack --dry-run` で確認してから `npm pack` を実行します。一時 HOME と一時ワークスペースで `studio skill install ./package.tgz --local` と `studio skill list --local` を実行し、対象外の依頼、入力不足、有効化、無効化も確認します。外部 AI との連携には個別の許可を得てください。指示ファイルを自動変更したり無断で公開したりしないでください。

## 必要な機能だけを確認

必要なときだけ studio docs service interactive-document.list-tasks --json で契約を確認します。照会で実行権限は付与されません。AGENTS.md に一覧を埋め込まず、保護データを取得しないでください。

## ショートカット

設定のショートカットで実際の割り当てを確認します。キー操作で許可や確認を代替しないでください。

`studio docs keybindings --json`

主キーは `primary` または `keys`、予備キーは `secondary`（例 `Leader J`）です。同じハンドラーを一度だけ登録し、プロジェクトの両方の割り当てとプレフィックスを確認します。
