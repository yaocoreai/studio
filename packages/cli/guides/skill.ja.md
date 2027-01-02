# Skill

package.json の `skill` でガイドを宣言します。`"proactiveSkill": true` を追加すると「AI スキル」にスイッチが表示され、プロジェクトの指示に概要を含めるかどうかをユーザーが選べます。

package.json でガイドを宣言し、リンク先を resources に追加します。ワークベンチの設定は AI の自動検出専用です。

```json
{
  "name": "studio-plugin-vendor",
  "version": "1.0.0",
  "studio": {
    "type": "plugin",
    "id": "vendor",
    "apiVersion": 1,
    "skill": "skill/SKILL.md",
    "resources": [
      "skill/theme.md"
    ]
  }
}
```

`skill/SKILL.md` → `./theme.md`

```sh
studio extension build vendor
studio extension verify vendor
studio extension pack vendor
studio extension install ./vendor-1.0.0.tgz --local --dry-run
```

vendor の親ディレクトリで実行します。現在のディレクトリに生成されたアーカイブのインストール計画を確認し、ローカル端末でインストールと認証を済ませてからガイドを開きます。

```sh
studio extension install ./vendor-1.0.0.tgz --local --yes
studio extension skill vendor
studio extension skill vendor/theme.md
```
