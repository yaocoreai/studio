---
name: studio-development
description: Studio プラグインの開発、デバッグ、パッケージ化、スロットへの登録、権限の確認を行います。
---

# プラグイン開発

独自のファイル形式やディレクトリ形式を扱う場合は、`studio extension skill studio/custom-formats.md` で解析、編集、保存、バージョン競合処理の完全な英語の例を参照してください。

## 設計方針と実装先の判断

ファイルとディレクトリはリソースです。プラグインが用途を定義します。Markdown、HTML、JSON などを優先し、任意のビューアがなくても権限とフィルターの範囲内で通常の閲覧を維持します。

1. OS、ブラウザー、npm、既存の依存関係を活用します。複雑なアプリは単独で動かし、コンポーネント、サービス、プロキシで連携します。
2. データと書き込み規則を管理するプラグインを拡張します。Dashboard は配置を担当し、CX がタスクを表示してカードを移動します。
3. 独立して無効化する必要があればプラグインを分けます。
4. 公開契約を再利用します。新設時は具体的な提供側と利用側、権限、エラー、提供側がない場合の動作を明記します。
5. 汎用の拡張機能が不足する場合に限り理由を示してコアを変更します。業務規則やプラグイン ID はコアに含めません。

既定の提供側を無効にし、同じ権限の独立したプラグインで公開 SDK による代替、アクセス拒否、終了時の解放を検証します。代替できない場合は設計上の原因を調べます。

## 起動方法と適用範囲

現在のディレクトリは `stu .` で開きます。`stu client list` で一覧を確認し、`stu client use ID` で選択して `stu client start` で起動します。保存済みフォルダは `stu launcher list`、実行中のセッションは `stu status --all --json` で確認します。プロジェクトのスクリプトは `stu run NAME` で実行します。 `stu .` で開き、同じフォルダーで `stu proxy list` を実行します。サービスは `npm run dev` で起動します。依存関係は自動インストールされません。

プロジェクトのパッケージは package.json の studio.plugins に宣言し、`stu list --json` で確認します。`stu extension create ID --local --json` が返すソースを編集します。配備情報はユーザーディレクトリに保存されます。ネイティブクライアントはユーザー単位で登録し、コードを確認します。許可の取り消しは `stu client revoke ID`、フォルダの信頼解除は `stu trust revoke .` です。

clientView で表示を登録し、clientSessions でセッションを探し、navigateTo で切り替えます。署名済み製品では createClient(product, sdk) が openSession(session) を返してネイティブウィンドウを開けます。launchUrl のチケットを公開しないでください。Studio リポジトリで `npm run test:mac:orbit` を実行して独立クライアントを検証します。

任意のディレクトリで `studio .` を実行できます。設定は任意です。package.json の studio に plugins と config を記述します。既存のコマンドは `studio run dev`、ソースの参照は `studio link ./tools/outline` を使います。信頼したコードは OS ユーザー権限で実行されます。契約のみのプラグインは contractNamespace を宣言できます。仮想リソースの境界は !/ です。

契約のみのプラグイン（`contracts`）はプラグイン契約にまとめます。単一のスロット（`ui.languages`, `ui.themes`, `ui.icons`, `ui.fonts`）にのみ登録するパックは外観に表示します。同じスロットの複数の項目は1パックとして扱います。設定や実行コード、複数の機能を持つプラグインはサイドバーに残ります。無効でも検索や `pluginId` を指定した `layout.open-settings` から開けます。

既定のプリセットの各プラグインは `package.json` に `studio.description` を指定します。サードパーティ製では任意です。利用者ができることを短い英語の一文で説明し、その原文をキーとして英語を含む全言語パックに訳文を登録します。設定のツールチップ、検索、詳細で共用し、手順やスキルの概要は別に管理します。

package.json の `skill` でガイドを宣言します。`"proactiveSkill": true` を追加すると「AI スキル」にスイッチが表示され、プロジェクトの指示に概要を含めるかどうかをユーザーが選べます。

確認後に `studio extension deploy ID --yes --json` を実行します。プレビューだけなら `studio extension dev ID --yes --json` を使います。信頼済みの通常のローカルビルドは自動実行されます。要求時のみ確認します。Mac アプリでは端末は不要です。パスワードを求めないでください。プレビューは置換、同じ ID のデプロイ、終了まで保持されます。接続済みのタブで `studio open PATH --verify --json` を使い、ビューが報告する表示状態を確認します。操作は別途テストします。

既定はプロジェクト用です。承認前にソースと依存関係を確認してください。

`studio extension list --skills --json` · `studio extension list --sources --json` · `studio extension create inspector` · `studio extension dev inspector --dry-run` · `studio extension deploy inspector --dry-run` · `studio extension create vendor --standalone`

`@studio/sdk` · `@studio/sdk/server` · `parseResourceRange(uri)` · `formatResourceRange(uri, range)` · `readTextRange(text, range)` · `replaceTextRange(text, range, replacement)`

`@studio/sdk` → `resourceAddress`, `fileSelection`, `aiInstructions`. `@studio/ui` → `ResourceStatus`, `ResourceProperties`, `resourceCopyActions`, `menuGroups`. Explorer → `file.menu`, `folder.menu`, `project.menu`, `resource.menu`, `resource.properties`. Files → `file.status`.

`studio extension skill studio/skill.md`


explorer.canvas と explorer.difference はそれぞれタブの下に単一のビューを表示します。内容は渡されません。独自の権限でタブとファイルを取得します。

見出しには `item.fragment`、同じ位置への再移動には `item.navigationId` を使います。両方とも保存しません。

`project.types` に `linkFiles: true` を指定すると、ファイルへのリンクをプロジェクトで開けます。`item.linkedFile` と `item.navigationId` は保存せず、移動時だけ使用します。

## UI デザインパターン

`@studio/ui` とテーマ変数を使います。外観でコンポーネント表示を有効にし、「デザインパターン」を開きます。`studio docs ui PreferenceRow --json` で引数を確認します。

- `SettingsExample`。`settings.content` では `PreferenceGroup` で設定をまとめ、適用範囲は `description`、補足は `footer` に記載します。切り替えには `PreferenceSwitch`、左に説明、右に操作を置く行には `PreferenceRow`、密な一覧には `compact` を使います。
- `ResultsExample`。読み込み中は `LoadingState`、失敗時は復旧操作付きの `ErrorState`、成功して結果が空のときのみ `EmptyState` を使います。`Disclosure` 内では `compact`、領域の状態には `ViewState`、入力欄には `InlineMessage` を使います。画面を閉じるときは処理を停止します。
- カンマ区切りの名前には `TagInput` を使い、`value` と `onChange` で文字列を管理します。Enter、カンマ、複数行の貼り付けでタグを追加し、保存前に入力中の値も検証します。
- `ActionsExample`。`Button` の主操作は `primary`、単独操作は `outline`、ツールバーは `ghost` にします。`IconButton` にラベルを付け、削除は `ConfirmDialog` で確認します。狭い行で単独ボタンの長い翻訳を折り返すには `<Button variant="outline" wrap>` を使います。

文言を翻訳し、キーボード、フォーカス、狭い幅、明暗テーマ、読み取り専用、提供元がない場合を確認します。色やホバーだけに頼らないでください。

## 実装と配布

1. スロットの提供元、登録 ID、入力、権限の検証箇所、依存関係が不足した場合の動作を確認します。`docs/runtime.mx/en.mdx`、公開 SDK、提供元のマニフェストを参照し、公式プリセットを変更せず独自の ID を使用してください。
2. [コマンド用テンプレート](templates/command-ja/package.json) のフォルダーをコピーして、パッケージ名、ID、タイトル、コマンドを変更します。`package.json` の最上位に name と version を記述し、プラグインの設定を studio にまとめます。必要な権限とサービスだけを宣言します。
3. ビューは `contributes.slots` に登録します。カードには `dashboard.widgets`、設定には `settings.content` を使います。公開ビューの置換には同じスロットと登録 ID を指定し、`render` を true にします。権限は個別に申請します。React は `@studio/ui` と `@studio/sdk/react` を使い、`entry` と `viewBundle` を宣言します。登録順をマニフェストと一致させ、開発依存関係をインストールして `studio extension build <dir>` を実行します。プロジェクト用プラグインは `studio extension create <id>` で作成します。
4. ホストのファイルサービスとフィルターを使用します。検証失敗時はアクセスを拒否し、他のプラグインの DOM、内部コード、ディスクに直接アクセスしません。無効化時には購読、ビュー、タイマー、タスクを解放します。
5. `npm pack --dry-run` で内容を確認してから `npm pack` を実行します。一時 HOME とテスト用ワークスペースで `studio extension install ./package.tgz --local` と `studio doctor` を実行します。認可前後、任意依存の欠落、再有効化、アンインストール後の復元、狭い画面を確認します。明示的な依頼がある場合のみ公開します。

## 単一表示スロットとビューア

`project.types` の `presentation` は既定で `package` です。ツリーと検索で内部を表示するには `folder` を宣言します。拡張子に一致するビューは `item.dir` だけを指定した汎用ビューより優先されます。

下記の契約を確認します。提供側は `exposes.slots` に `mode: "single"`、`selectable: true`、`mapping.keys`（リソースは `["item.dir", "item.ext"]`）を宣言します。`Slot` で表示し、`registry.get` で列挙、`registry.resolve` で選択します。ツールは共存でき、ファイルフィルターは順に実行されます。

次の項目を `contributes.slots` に追加し、同じ順序でビューを提供します。公式ビューを置き換えないよう固有の ID を使います。権限と条件の確認後、一時選択、ユーザー既定、公式 primary、拡張 primary、editor、fallback の順に選択します。同順位では order を使います。alternative は明示的な選択または既定の指定が必要です。openWith でメニュー候補を絞れます。

`ResourceView` でファイルを表示し、`resolveViewer` で候補を調べ、独自のビューでは必要に応じて `ViewerSwitcher` を使います。`requestViewer(owner, id)` はユーザー操作時のみ呼び出します。外部プラグインは `useSlotMappings` で参照できますが既定値は変更できません。「設定 → 一般 → ファイルの関連付け」を案内します。架空のファイルで未保存時の拒否、保護、無効化、再有効化、リセットを検証します。

公式のファイルツリーとツールバーにビューア選択メニューはありません。プレビューと編集は一方だけを表示し、プレビュー中の変更や書き込みは禁止します。モード変更は関連付けに影響しません。明示的な指定がない場合、未保存の変更を保存してから新しい関連付けを適用します。架空のファイルで保存後の切り替え、再読み込み、リセットを確認します。

拡張子が同じでもファイルとフォルダーの既定値は別です。種類と状態を組み合わせて絞り込めます。プロジェクトの右クリックメニューで「フォルダーとして開く」を選びます。新規ファイルからプロジェクトの種類を選ぶとテンプレートが適用されます。

`resourceKind(useStudio(), item)` · `match.dir = false` (ファイル) · `match.dir = true` + `project.types` (プロジェクトフォルダー)

```json
{
  "slot": "resource.views",
  "id": "outline.markdown",
  "title": "Outline",
  "role": "alternative",
  "render": true,
  "match": {
    "dir": false,
    "extensions": [
      ".md",
      ".markdown"
    ]
  }
}
```

```sh
studio docs slots explorer --json
studio docs interfaces files --json
studio docs sdk resolveViewer --json
studio docs sdk useSlotMappings --json
studio docs ui ViewerSwitcher --json
```

設定、キャッシュ、永続データには `pluginStorage(useStudio(), area)` を使います。場所と識別はホストが管理します。認証情報は保存しないでください。

`config | cache | data` · `services: ["pluginStorage"]` · `studio docs sdk pluginStorage --json`

## プロジェクトの判定とビューアー機能

`project.types` にディレクトリの拡張子と `identify` を宣言します。`allFiles`、`anyFiles`、`allDirectories` は直下の全ファイル、いずれかのファイル、全ディレクトリを指定します。`list` の `item.projectState` と `item.projectType` を確認し、`resource.views` の `projectType` と `viewerCapabilities` を宣言します。`resolveViewer` は `reason` と `diagnostics` を返します。`ViewerSwitcher` には `consumes` に `layout.open-settings` を追加します。機能宣言は権限を付与しません。

```json
[
  {"slot":"project.types","id":"book","match":{"dir":true,"extensions":[".book"]},"identify":{"allFiles":["index.json"]}},
  {"slot":"resource.views","id":"book","match":{"dir":true,"extensions":[".book"]},"projectType":"demo:book","viewerCapabilities":{"preview":true,"edit":false,"convert":true,"export":true},"render":true}
]
```

### CX · ボードのタスク

CX はダッシュボードに未完了のタスクを表示します。キャンバス名でキャンバスを開き、タイトルでカードに移動します。状態を選ぶとカードが移動し、完了したタスクは一覧から消えます。

状態はカードの `column` に記録します。`canvas.get-board` には `project.tasks.read`、更新には `project.tasks.write` と index.json の最新リビジョンが必要です。変更時に再取得し、削除は `get-task` で確認します。

`todo` · `in-progress` · `done`

```tsx
useExtensionEvent('canvas.board-changed', refreshTasks, onError, { project })
const actions = useExtensionActions()
const requestDelete = () => actions.run('canvas.delete-task', {
  path: project, id, expectedRevision: board.revision,
})
```

## 必要な機能だけを確認

studio docs service canvas.list-tasks --json で契約を調べます。consumes に完全な ID を指定し、必要最小限の permissions を要求します。useExtensionEvent の通知後は再取得し、更新には expectedRevision を渡します。独立した環境で型と権限拒否を確認します。

## マインドマップのビューアー API

ファイルはプロジェクト用の mindmap、XMind、FreeMind、OPML 用の mindmap.exchange、Markdown 用の選択肢 mindmap.markdown を提供します。ディレクトリの宣言を調べるには dir を true にします。開く前に実際のプロジェクトの種類と権限を確認してください。

必要な API のみ `consumes` に宣言します。`files.list-formats`、`files.list-viewers`、`files.detect-format` とイベント `files.viewers-changed` は既定でファイルが対象です。フォルダーには `{ "dir": true }` を渡します。拡張子は候補の判定にのみ使います。`explorer.projects.read` 権限で `explorer.list-projects` を使い、`projectType` が `files:mindmap` で入口が `map.json` のプロジェクトを確認します。同じ拡張子のファイルや空のフォルダーは対象外です。`files.get-capabilities` は権限を付与しません。ユーザー操作時のみ `read` で `explorer.open-with` を呼びます。外部形式はコピーに変換して編集します。`mindmap` をプラグイン ID に使ったり、マッピングを直接書き換えたりしないでください。

```json
{
  "consumes": ["files.detect-format", "files.get-capabilities", "explorer.open-with"],
  "permissions": ["read"]
}
```

```tsx
const services = useExtensionServices()
const actions = useExtensionActions()
const inspectFolder = () => services.call('files.detect-format', { name: 'Trip.mindmap', dir: true })
const inspectViewer = () => services.call('files.get-capabilities', { owner: 'files', id: 'mindmap' })
const openOutline = () => actions.run('explorer.open-with', {
  path: 'Trip.md', owner: 'files', id: 'mindmap.markdown'
})
```

## 入れ子の iframe からの全体ダイアログ

次の項目を `package.json` に統合します。ユーザー操作で `@studio/ui` の `GlobalPrompt` を表示し、`onConfirm`、`onCancel`、`onError` で閉じます。

```json
{
  "studio": { "consumes": ["layout.show-prompt"] }
}
```

例は標準レイアウト用です。別の提供元では `studio.consumes` に操作 ID またはバージョン付き契約を宣言し、`GlobalPrompt.action` や `ViewerSwitcher.settingsAction` に渡します。

`@studio/sdk/react` の `useExtensionActions()` から `layout.show-prompt` を呼び出すと `confirmed`、`value`、`choice` を返します。権限の拒否とキャンセルを区別し、同時に一件だけ要求します。パスワード、トークン、保護された原文を送信しないでください。

## リソースの作成と変換

resource.types に match と create（schema、uiSchema、template）を定義します。consumes に各サービスを宣言し read と write を申請します。values は JSON 文字列です。変換には両方のサービスを宣言します。旧形式はユーザー確認後のみ files.upgrade-mindmap を呼び、競合時は再読込します。

`explorer.list-resource-types` の `extensions` は表示可能な拡張子を含みます。作成時は `createExtensions` を確認してください。Files では `.mdx` を表示できますが、Markdown の作成対象は `.md` です。既存パスは `explorer.resolve-resource` で調べ、`useSlotMappings` の行は `slot`、`ctx.item.dir`、`type` で区別します。`exampleConsumes` は例に必要な追加サービスの一覧で、権限を付与しません。

「新規ファイル」は `explorer.create-file`、`explorer.create-project`、`explorer.request-create` で開きます。`resource.types` のフォームはホストが `@studio/ui` の `DialogForm` と `SchemaForm` で表示します。 ファイルテンプレートで独自の拡張子を使う場合のみ、プレビューと作成時に指定します `type`, `dir: false`, `useFileName: true` (`explorer.preview-create`, `explorer.create-resource`).

- `explorer.list-resource-types`, `explorer.get-resource-type`, `explorer.resolve-resource`, `explorer.list-creators`, `explorer.get-create-schema`, `explorer.request-create`
- `resource.converters` → `explorer.list-converters`, `explorer.import-resource`, `explorer.export-resource`, `explorer.convert-resource`
- `files.validate-mindmap`, `files.list-topics`, `files.get-topic`, `files.get-topic-path`, `files.search-topics`
- `files.create-topic`, `files.update-topic`, `files.move-topic`, `files.duplicate-topic`, `files.reorder-topics`, `files.delete-topic`, `files.batch-topics`
- `files.active-mindmap`, `files.selected-topic`, `files.mindmap-changed`, `files.topic-selection-changed`, `files.mindmap-view-changed`


```json
{"slot":"resource.types","id":"note","title":"Note","match":{"dir":false,"extensions":[".note"]},"create":{"schema":{"type":"object","required":["title"],"properties":{"title":{"type":"string","maxLength":100}}},"uiSchema":{"title":{"defaultFrom":"name"}},"template":{"$text":"# {title}"}}}
```

テキスト、Markdown、対話型文書の作成時は values を省略します。マップは中心トピックのみで始まり、版を確認して子を追加します。

```ts
const services = useExtensionServices()
async function create() {
  const input = { type: 'files:mindmap', path: 'Trip.mindmap', values: JSON.stringify({ title: 'Trip' }) }
  const plan = await services.call('explorer.preview-create', input)
  return services.call('explorer.create-resource', input)
}
async function add(project: string) {
  const map = await services.call('files.get-mindmap', { project })
  if (!map.stable) return
  return services.call('files.create-topic', {
    project, expectedRevision: map.revision, parentId: map.topics[0].id, title: 'Plan'
  })
}
```

```sh
studio docs service explorer.get-create-schema --json
studio docs service files.batch-topics --json
studio docs action explorer.request-create --json
studio docs ui SchemaForm --json
```

### 外部プラグインとリソースフォーム

explorer.get-create-schema の結果を JSON.parse で解析し、@studio/ui の SchemaForm に渡します。values には入力を JSON 文字列で指定します。useSlotMappings で既定値を読み取ります。変更はユーザーが設定で行います。type または dir と path を指定します。

```json
{
  "permissions": [
    "read",
    "write"
  ],
  "consumes": [
    "explorer.get-create-schema",
    "explorer.preview-create",
    "explorer.create-resource",
    "explorer.list-converters",
    "explorer.export-resource",
    "files.export-resource",
    "explorer.import-resource",
    "files.import-resource",
    "files.get-mindmap",
    "files.create-topic"
  ]
}
```


```tsx
import { useState } from 'react'
import { useExtensionServices, useData } from '@studio/sdk/react'
import { Button, SchemaForm } from '@studio/ui'

function CreateMap() {
  const services = useExtensionServices()
  const [value, setValue] = useState({})
  const type = 'files:mindmap'
  const { data } = useData(async () =>
    JSON.parse(await services.call('explorer.get-create-schema', { type })), [])
  const create = async () => {
    const input = { type, path: 'Trip.mindmap', values: JSON.stringify(value) }
    await services.call('explorer.preview-create', input)
    await services.call('explorer.create-resource', input)
  }
  return data && <><SchemaForm {...data} name="Trip" value={value} onChange={setValue} />
    <Button onClick={create}>Create</Button></>
}
```

### 変換権限とトピックの版

consumes に Explorer と変換サービスの両方を宣言します。explorer.list-converters で service を調べ、converter で提供元を選びます。最新の revision を expectedRevision に渡します。VERSION_CONFLICT では再読込して変更を確認します。旧形式ではユーザーの確認後に files.upgrade-mindmap を呼びます。

```ts
const services = useExtensionServices()
const exportMap = () => services.call('explorer.export-resource', {
  path: 'Trip.mindmap', target: 'Trip.opml', converter: 'files:mindmap.export'
})
const importMap = () => services.call('explorer.import-resource', {
  path: 'Trip.opml', target: 'Copy.mindmap', converter: 'files:mindmap.import'
})
```

- `files.list-converters`, `files.convert-resource`, `files.import-resource`, `files.export-resource`
- `files.focus-topic`, `files.edit-topic`, `files.expand-topic`, `files.collapse-topic`
- `files.set-mindmap-layout`, `files.set-mindmap-connection`, `files.fit-mindmap`, `files.center-mindmap`, `files.undo-mindmap`, `files.redo-mindmap`


## 入れ子のビューのカスタムフォーム

プラグインの `layout.overlay` に `surface: "overlay"` と `render: true` を指定します。`provides` には `kind: "action"`、`runtime: "view"`、`visibility: "private"`、同名の `id` と `command`、入出力のオブジェクトスキーマを宣言します。

呼び出し元で `useOverlayLauncher`、浮動ビューで `useOverlayForm` と `@studio/ui` の `Modal` を使用します。検証後に `request.submit(result)` を呼び、閉じるときは `request.cancel()` で null を返します。非同期処理は `request.signal` に従います。

公開設定は usePluginSettings(owner).snapshot(key) の revision を浮動ビューに渡し、set(key, JSON.stringify(value), revision) で保存します。機密情報は禁止です。ファイル更新は fileSystem(useStudio()).write(path, text, revision) を使い、再読込で確認します。競合時は下書きを保持し、保存成功後に request.submit(result) を呼びます。

保存には別途権限とバージョン確認が必要です。機密情報は送信しないでください。

## 多言語文書

CX は無限キャンバスとタスクボードのプロジェクトです。初回は全体を表示し、次回は位置と倍率を復元します。子フォルダー内も含め CX の入れ子は禁止です。File ノードの `props.src` に `./Manual.mx` を指定します。

`Manual.mx/` に `ja.md` や `en.mdx` を置き、直接編集します。設定ファイルや専用の素材フォルダーは不要です。手動選択、表示言語、同じ言語と文字体系、名前順の最初の読み取り可能な言語ファイルの順に選択します。CX と MX はディレクトリ専用です。

## ショートカット

contributes.keybindings にプラグイン固有の ID、title、keys、scope を宣言します。global は layout.overlay に、view は対象画面に useKeybinding で登録します。

`studio docs keybindings --json`

主キーは `primary` または `keys`、予備キーは `secondary`（例 `Leader J`）です。同じハンドラーを一度だけ登録し、プロジェクトの両方の割り当てとプレフィックスを確認します。

Plugin authorization · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

依頼時のみ `studio launcher install` を実行します。`stu` はヘルプ、`stu .` はブラウザを開きます。Launcher でフォルダを選択します。

`studio launcher start --window -w .` は WebKit、`--browser` はブラウザで開きます。`studio launcher status` の URL は独立したページを開きます。

`studio status --all --json` で実行中のインスタンスを確認し、必要なら `-p PORT` で選択します。`studio open "docs/report.md" --no-open --json` の `resources[0].url` を Codex の内蔵ブラウザで開き、表示を確認します。既存のタブは切り替わりません。再起動後はリンクを再取得してください。

表示中のビューでは `useViewLifecycle()` と `useQuery` を使い、機密情報を除く読み取り結果を再利用できます。提供側は宣言済みイベントを `useExtensionEvents().emit` で通知し、購読側は `consumes` に ID を宣言して `invalidateOn` を指定します。

## プロジェクトのプライバシー

project.types の任意の `resourceCapabilities["privacy.resource"]` で直下のファイルごとに操作を指定します。children は一階層だけ子プロジェクトの規則に委ねます。省略するとプロジェクトのプライバシーメニューは表示されません。個別ファイルの操作は独立しています。

```json
{
  "slot": "project.types",
  "id": "book",
  "match": {
    "dir": true,
    "extensions": [
      ".book"
    ]
  },
  "resourceCapabilities": {
    "privacy.resource": {
      "version": 1,
      "options": {
        "rules": [
          {
            "names": [
              "index.mdx"
            ],
            "operations": [
              "redact"
            ]
          },
          {
            "extensions": [
              ".md",
              ".mdx"
            ],
            "exclude": [
              "index.mdx"
            ],
            "operations": [
              "redact",
              "encrypt",
              "decrypt"
            ]
          }
        ],
        "children": [
          "multilingual:mx"
        ]
      }
    }
  }
}
```

プラグイン契約は contracts で定義し、provides の implements で実装します。consumes に契約 ID とバージョンを指定します。設定でプロバイダーを変更できます。

`studio docs contracts --json`

ctx.provide(name, binding, version) は選択された提供元に従います。JS、MJS、TS と web.transform は stu preview open 向けに mount(root) を公開できます。

DOM ビューは @studio/sdk と @studio/sdk/dom、React フックは @studio/sdk/react を使います。runtime server と system.native.run を宣言した npm パッケージは stu . で個別に許可した後、ユーザー権限で実行します。stu trust revoke . で取り消して再起動します。

`stu extension create sample --dom` で React 不要の DOM プラグインを作成します。

stu host use パッケージ でグローバル npm ホストを選択します。現在の認証機能で承認後に再起動してください。全プロジェクトで完全な権限を付与します。

`stu host list` · `stu host remove ID`

既定では OS 認証を使用します。設定で専用のパスワードに変更できます。保管庫は独立しています。プロバイダーは capabilities と verify を公開します。

## 翻訳の確認

`@studio/sdk/react` の `useTranslation()` に固定の英語キーを渡し、タイトル、説明、拡張項目、アクセシビリティラベル、メッセージ全文を翻訳します。`{count}` などの値は翻訳後に挿入します。ID とユーザーデータは変更しません。同梱プラグインでは en、zh-CN、de、ja、ko の `languages/<locale>/package.json` を更新します。外部の `ui.languages` は一部の項目のみ上書きできます。

`node --test tests/integration/language.test.mjs tests/integration/translation-coverage.test.mjs`

## ResourceView · CX / MX

CX は index.json だけで開き、必要な資料を File ノードで追加します。MX は本文のツールバーで言語を選択し、自動選択に戻すと設定を解除します。リンクと保存には実際のファイルパスを使います。両者は独立しています。独自のビューでは viewerCapabilities.embed と ResourceView の container、item、presentation.selector、onSelectOption を使います。inlineToolbar を宣言した場合は未保存の変更を確認してから returnViewResult を呼びます。例は tests/fixtures/variant-view です。
