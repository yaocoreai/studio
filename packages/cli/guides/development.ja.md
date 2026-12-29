---
name: studio-development
description: Studio プラグインの開発、デバッグ、パッケージ化、スロットへの登録、権限の確認を行います。
---

# プラグイン開発

確認後に `studio extension deploy ID --yes --json` を実行します。プレビューだけなら `studio extension dev ID --yes --json` を使います。信頼済みの通常のローカルビルドは自動実行されます。要求時のみ確認します。Mac アプリでは端末は不要です。パスワードを求めないでください。プレビューは置換、同じ ID のデプロイ、終了まで保持されます。接続済みのタブで `studio open PATH --verify --json` を使い、ビューが報告する表示状態を確認します。操作は別途テストします。

既定はプロジェクト用です。承認前にソースと依存関係を確認してください。

`studio extension list --skills --json` · `studio extension list --sources --json` · `studio extension create inspector` · `studio extension dev inspector --dry-run` · `studio extension deploy inspector --dry-run` · `studio extension create vendor --standalone`

`@studio/sdk` · `@studio/sdk/server` · `parseResourceRange(uri)` · `formatResourceRange(uri, range)` · `readTextRange(text, range)` · `replaceTextRange(text, range, replacement)`

`@studio/sdk` → `resourceAddress`, `fileSelection`, `aiInstructions`. `@studio/ui` → `ResourceStatus`, `ResourceProperties`, `resourceCopyActions`, `menuGroups`. Explorer → `file.menu`, `folder.menu`, `project.menu`, `resource.menu`, `resource.properties`. Files → `file.status`.

`studio extension skill studio/skill.md`


explorer.canvas と explorer.difference はそれぞれタブの下に単一のビューを表示します。内容は渡されません。独自の権限でタブとファイルを取得します。

見出しには `item.fragment`、同じ位置への再移動には `item.navigationId` を使います。両方とも保存しません。内部リンクの転送には resource.links が必要です。

## 個人用とプロジェクト用の開発

個人用は `--global` と `~/.studio/plugins/outline`、プロジェクト用は `--local` と `./.studio/plugins/outline` を使います。ワークスペースのルートから実行します。既存のソースは作成せず、dev と deploy にパスを渡せます。ソース、依存関係、権限、対象を確認してから `--yes` を使います。プレビューは実際のファイルにアクセスできるため架空のデータで確認します。依頼された場合のみデプロイします。

`studio extension store list` で容量と参照を確認し、`studio extension store prune --dry-run` で対象を確認してから `studio extension store prune` で手動削除します。

```sh
studio extension create outline --local
npm --prefix ./.studio/plugins/outline install
studio extension dev outline --local --dry-run
studio extension dev outline --local --yes
# Ctrl+C
npm --prefix ./.studio/plugins/outline run typecheck
studio extension deploy outline --local --dry-run
studio extension deploy outline --local --yes
studio extension info outline --local
```

ビルド失敗後の復旧と未保存の編集を確認してください。権限変更時は再確認してプレビューを再起動します。更新も deploy を使います。ローカル利用には公開不要です。

## 実装と配布

1. スロットの提供元、登録 ID、入力、権限の検証箇所、依存関係が不足した場合の動作を確認します。`docs/runtime.ax/index.mdx`、公開 SDK、提供元のマニフェストを参照し、公式プリセットを変更せず独自の ID を使用してください。
2. [コマンド用テンプレート](templates/command-ja/plugin.json) のフォルダーをコピーして、パッケージ名、ID、タイトル、コマンドを変更します。`package.json` の `studio.manifest` を `plugin.json` に設定し、バージョンを一致させます。必要な権限とサービスだけを宣言します。
3. ビューは `contributes.slots` に登録します。カードには `dashboard.widgets`、設定には `settings.content` を使います。公開ビューの置換には同じスロットと登録 ID を指定し、`render` を true にします。権限は個別に申請します。React は `@studio/ui` と `@studio/sdk` を使い、`entry` と `viewBundle` を宣言します。登録順をマニフェストと一致させ、開発依存関係をインストールして `studio extension build <dir>` を実行します。プロジェクト用プラグインは `studio extension create <id>` で作成します。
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

`config | cache | data` · `services: ["pluginStorage"]` · `permissions: ["plugin.storage.read", "plugin.storage.write"]` · `studio docs sdk pluginStorage --json`

## プロジェクトの判定とビューアー機能

`project.types` にディレクトリの拡張子と `identify` を宣言します。`allFiles`、`anyFiles`、`allDirectories` は直下の全ファイル、いずれかのファイル、全ディレクトリを指定します。`list` の `item.projectState` と `item.projectType` を確認し、`resource.views` の `projectType` と `viewerCapabilities` を宣言します。`resolveViewer` は `reason` と `diagnostics` を返します。`ViewerSwitcher` には `consumes` に `layout.open-settings` を追加します。機能宣言は権限を付与しません。

```json
[
  {"slot":"project.types","id":"book","match":{"dir":true,"extensions":[".book"]},"identify":{"allFiles":["index.json"]}},
  {"slot":"resource.views","id":"book","match":{"dir":true,"extensions":[".book"]},"projectType":"demo:book","viewerCapabilities":{"preview":true,"edit":false,"convert":true,"export":true},"render":true}
]
```

### .ax プロジェクトとタスクの状態

プロジェクトの状態は `index.json` の `project.status` だけに保存し、作成画面、設定、カードで共有します。タスクの `column` は固定の3列から選びます。移動してもプロジェクトの状態は変わりません。

`todo` · `in-progress` · `done`

固定列の ID は表示名や完了フラグより優先されます。プロジェクトの状態が不明な場合、カードと SDK はファイルを変更せず既定値を表示します。プロジェクト設定を保存する前に有効な状態を選択してください。

`document.get-board` には `project.tasks.read` と `project.info.read` が必要です。status はプロジェクトの状態、revision はボード用です。状態変更には get-project-status の revision を使います。

タスクの参照には `project.tasks.read` で `list-tasks` または `get-board-summary` を使います。更新にはさらに `project.tasks.write` が必要です。状態変更には `project.info.read` と `project.info.write` が必要です。初期値を取得し、プロジェクトとボードを別々に購読して通知後に再取得します。削除は表示中のボードで確認します。true は受付のみです。キャンセル時は残るので `get-task` で確認します。

```tsx
useExtensionEvent('document.status-changed', refreshStatus, onError, { project })
useExtensionEvent('document.board-changed', refreshTasks, onError, { project })
const actions = useExtensionActions()
const requestDelete = () => actions.run('document.delete-task', {
  path: project, id, expectedRevision: board.revision,
})
```

## 必要な機能だけを確認

studio docs service document.list-tasks --json で契約を調べます。consumes に完全な ID を指定し、必要最小限の permissions を要求します。useExtensionEvent の通知後は再取得し、更新には expectedRevision を渡します。独立した環境で型と権限拒否を確認します。

## マインドマップのビューアー API

ファイルはプロジェクト用の mindmap、XMind、FreeMind、OPML 用の mindmap.exchange、Markdown 用の選択肢 mindmap.markdown を提供します。ディレクトリの宣言を調べるには dir を true にします。開く前に実際のプロジェクトの種類と権限を確認してください。

必要な API のみ `consumes` に宣言します。`files.list-formats`、`files.list-viewers`、`files.detect-format` とイベント `files.viewers-changed` は既定でファイルが対象です。フォルダーには `{ "dir": true }` を渡します。拡張子は候補の判定にのみ使います。`explorer.projects.read` 権限で `explorer.list-projects` を使い、`projectType` が `files:mindmap` で入口が `map.json` のプロジェクトを確認します。同じ拡張子のファイルや空のフォルダーは対象外です。`files.get-capabilities` は権限を付与しません。ユーザー操作時のみ `explorer.tabs.run` と `read` で `explorer.open-with` を呼びます。外部形式はコピーに変換して編集します。`mindmap` をプラグイン ID に使ったり、マッピングを直接書き換えたりしないでください。

```json
{
  "consumes": ["files.detect-format", "files.get-capabilities", "explorer.open-with"],
  "permissions": ["explorer.tabs.run", "read"]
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

次の項目を `plugin.json` に統合します。ユーザー操作で `@studio/ui` の `GlobalPrompt` を表示し、`onConfirm`、`onCancel`、`onError` で閉じます。

```json
{
  "consumes": ["layout.show-prompt"],
  "permissions": ["layout.prompts.run"]
}
```

`@studio/sdk` の `useExtensionActions()` から `layout.show-prompt` を呼び出すと `confirmed`、`value`、`choice` を返します。権限の拒否とキャンセルを区別し、同時に一件だけ要求します。パスワード、トークン、保護された原文を送信しないでください。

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
import { useExtensionServices, useData } from '@studio/sdk'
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

英語の既定文書 index.mdx と同じ場所に index-zh.mdx または index-zh-CN.mdx を追加します。プラグイン設定の「表示言語に合わせる」は既定でオンです。地域付き言語、基本言語、既定の順で選び、オフでは既定のみを使います。有効なプラグイン設定は index.json の entry に優先します。docs/home.mdx には docs/home-ja.mdx を使います。MDX のみが対象で自動翻訳はありません。表示中のファイルを編集し、明示したパスとマニフェストを維持します。キャンバス、ボード、素材は共通で全言語をまとめて出力します。

`followDocumentLanguage` = `true` · `documentEntry` · `portable.entryExtensions` = `[".mdx"]`

```json
{
  "permissions": ["read", "project.info.read"],
  "consumes": ["document.list-document-languages", "document.resolve-document-entry"]
}
```

```ts
const api = useExtensionServices()
const project = 'Demo.ax'
const variants = await api.call('document.list-document-languages', { project })
const { base, entry, language, matchedLanguage, following } =
  await api.call('document.resolve-document-entry', { project })
```

追従をオフにすると既定のファイルを使用します。編集中は保存後に切り替わります。手動で開いたファイルのパスは変わりません。 自動選択には src のない Program ノードを使い、既定のファイルを残します。index-zh-CN.mdx と index-zh_CN.mdx のように同じ言語の候補が複数ある場合、その言語はスキップされます。

追従がオフでも list-document-languages はプロジェクト相対パスを返します。resolve-document-entry の matchedLanguage が空文字なら既定です。どちらもメタデータのみです。保存には編集開始時のパスとリビジョンを使います。

## ショートカット

contributes.keybindings にプラグイン固有の ID、title、keys、scope を宣言します。global は layout.overlay に、view は対象画面に useKeybinding で登録します。

`studio docs keybindings --json`

主キーは `primary` または `keys`、予備キーは `secondary`（例 `Leader J`）です。同じハンドラーを一度だけ登録し、プロジェクトの両方の割り当てとプレフィックスを確認します。

Plugin authorization · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

macOS では依頼時のみ `studio app install` を実行します。初回や既定のフォルダがない場合は保存先を選択します。`studio` で追加し、サイドバーで手動で切り替えます。テストには `--no-open` を使います。

`studio app start --window -w .` は WebKit、`--browser` はブラウザで開きます。`studio app status` の URL は独立したページを開きます。

`studio status --all --json` で実行中のインスタンスを確認し、必要なら `-p PORT` で選択します。`studio open "docs/report.md" --no-open --json` の `resources[0].url` を Codex の内蔵ブラウザで開き、表示を確認します。既存のタブは切り替わりません。再起動後はリンクを再取得してください。

表示中のビューでは `useViewLifecycle()` と `useQuery` を使い、機密情報を除く読み取り結果を再利用できます。提供側は宣言済みイベントを `useExtensionEvents().emit` で通知し、購読側は `consumes` に ID を宣言して `invalidateOn` を指定します。
