---
name: studio-development
description: Studio 플러그인을 개발, 디버깅 및 패키징하고 슬롯에 기능을 등록한 후 권한을 확인합니다.
---

# 플러그인 개발

검토 후 `studio extension deploy ID --yes --json`을 실행합니다. 미리보기만 필요하면 `studio extension dev ID --yes --json`을 사용합니다. 신뢰한 일반 로컬 빌드는 자동 실행됩니다. 요청할 때만 승인합니다. Mac 앱에는 터미널이 필요하지 않습니다. 비밀번호를 요청하지 마세요. 미리보기는 교체, 같은 ID 배포 또는 종료 시까지 유지됩니다. 연결된 탭에서 `studio open PATH --verify --json`으로 뷰의 가시성 보고를 확인하고 상호작용은 별도로 테스트하세요.

기본 범위는 프로젝트입니다. 승인 전에 소스와 종속 항목을 검토하세요.

`studio extension list --skills --json` · `studio extension list --sources --json` · `studio extension create inspector` · `studio extension dev inspector --dry-run` · `studio extension deploy inspector --dry-run` · `studio extension create vendor --standalone`

`@studio/sdk` · `@studio/sdk/server` · `parseResourceRange(uri)` · `formatResourceRange(uri, range)` · `readTextRange(text, range)` · `replaceTextRange(text, range, replacement)`

`@studio/sdk` → `resourceAddress`, `fileSelection`, `aiInstructions`. `@studio/ui` → `ResourceStatus`, `ResourceProperties`, `resourceCopyActions`, `menuGroups`. Explorer → `file.menu`, `folder.menu`, `project.menu`, `resource.menu`, `resource.properties`. Files → `file.status`.

`studio extension skill studio/skill.md`


explorer.canvas와 explorer.difference는 탭 아래에 단일 보기를 표시합니다. 파일 내용은 전달되지 않습니다. 자체 권한으로 탭과 파일을 조회하세요.

제목 위치는 `item.fragment`로, 반복 이동은 `item.navigationId`로 확인합니다. 두 값을 저장하지 마세요. 내부 링크 전달에는 resource.links 권한이 필요합니다.

## 개인용 및 프로젝트용 개발

개인용은 `--global`과 `~/.studio/plugins/outline`, 프로젝트용은 `--local`과 `./.studio/plugins/outline`을 사용합니다. 작업 공간 루트에서 실행하세요. 기존 소스는 생성 단계를 건너뛰고 dev와 deploy에 경로를 전달하세요. 소스, 의존성, 권한과 대상을 확인한 뒤에만 `--yes`를 사용하세요. 미리보기는 실제 작업 공간에 접근하므로 가상 데이터로 테스트하세요. 요청한 경우에만 배포하세요.

`studio extension store list`로 용량과 참조를 확인하고 `studio extension store prune --dry-run`으로 미리 본 후 `studio extension store prune`으로 직접 정리합니다.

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

빌드 오류 복구 및 저장하지 않은 편집 내용을 확인하세요. 권한 변경 시 다시 검토하고 미리보기를 재시작하세요. 업데이트에도 deploy를 사용합니다. 로컬 사용에는 공개가 필요 없습니다.

## 구현과 배포

1. 슬롯 제공자, 기여 ID, 입력, 권한을 검사하는 위치, 의존성이 없을 때의 동작을 확인합니다. `docs/runtime.ax/index.mdx`, 공개 SDK와 제공자의 매니페스트를 확인합니다. 고유한 ID를 사용하고 공식 프리셋은 그대로 유지합니다.
2. [명령 플러그인 템플릿](templates/command-ko/plugin.json) 폴더를 복사하고 패키지 이름, ID, 제목 및 명령을 바꿉니다. `package.json`의 `studio.manifest`를 `plugin.json`으로 지정하고 두 버전을 일치시킵니다. 필요한 권한과 서비스만 선언합니다.
3. `contributes.slots`에 화면을 등록합니다. 홈 카드는 `dashboard.widgets`, 설정은 `settings.content`를 사용합니다. 공개 화면을 교체하려면 동일한 슬롯과 기여 ID에 `render`를 true로 설정하고 별도로 권한을 요청합니다. React 화면에는 `@studio/ui`와 `@studio/sdk`를 사용합니다. `entry`와 `viewBundle`을 선언하고 등록 순서를 매니페스트와 맞춘 후 개발 의존성을 설치하고 `studio extension build <dir>`을 실행합니다. 프로젝트 플러그인은 `studio extension create <id>`로 생성합니다.
4. 호스트 파일 서비스와 필터를 사용하고 검증 실패 시 접근을 거부합니다. 다른 플러그인의 DOM, 내부 코드 또는 디스크에 직접 접근하지 않습니다. 비활성화 시 구독, 화면, 타이머 및 작업을 정리합니다.
5. `npm pack --dry-run`으로 확인 후 `npm pack`을 실행합니다. 임시 HOME과 작업 공간에서 `studio extension install ./package.tgz --local`과 `studio doctor`을 실행합니다. 승인 전후, 선택적 의존성 누락, 반복 활성화, 제거 후 복구, 좁은 화면을 검사합니다. 명시적인 요청이 있을 때만 게시합니다.

## 단일 슬롯과 뷰어

`project.types`의 기본 `presentation`은 `package`입니다. 트리와 검색에 하위 항목을 표시하려면 `folder`를 지정하세요. 확장자에 맞는 뷰가 `item.dir`만 지정한 일반 뷰보다 우선합니다.

아래 계약을 확인하세요. 제공자는 `exposes.slots`에 `mode: "single"`, `selectable: true`, `mapping.keys`(리소스는 `["item.dir", "item.ext"]`)를 선언합니다. `Slot`으로 표시하고 `registry.get`으로 나열하며 `registry.resolve`로 선택합니다. 도구는 공존하며 파일 필터는 순서대로 실행됩니다.

다음 항목을 `contributes.slots`에 추가하고 같은 순서로 뷰를 제공합니다. 공식 뷰를 대체하지 않도록 고유 ID를 쓰세요. 권한과 조건을 확인한 뒤 임시 선택, 사용자 기본값, 공식 primary, 확장 primary, editor, fallback 순으로 선택합니다. 같은 단계에서는 order를 따릅니다. alternative는 명시적 선택이나 사용자 기본값이 필요합니다. openWith로 메뉴 후보를 제한할 수 있습니다.

`ResourceView`로 파일을 표시하고 `resolveViewer`로 후보를 확인한 뒤 사용자 지정 보기에서만 필요에 따라 `ViewerSwitcher`를 사용하세요. `requestViewer(owner, id)`는 사용자 동작 시에만 호출하세요. 외부 플러그인은 `useSlotMappings`로 조회할 수 있지만 기본값을 변경할 수 없습니다. 설정 → 일반 → 유형 매핑으로 안내하세요. 가상 파일로 미저장 시 전환 차단, 보호, 비활성화, 재활성화 및 초기화를 확인하세요.

공식 파일 트리와 도구 모음에는 뷰어 선택 메뉴가 없습니다. 미리 보기와 편집 중 하나만 표시하고 미리 보기에서는 변경과 쓰기를 막으세요. 모드 전환은 유형 매핑을 바꾸지 않습니다. 뷰어를 직접 지정하지 않은 파일은 편집 내용을 저장한 후 새 매핑을 따릅니다. 가상 파일로 저장 후 전환, 새로 고침 후 유지 및 초기화를 확인하세요.

확장자가 같은 파일과 폴더의 기본값은 별개입니다. 유형과 상태를 함께 필터링하세요. 프로젝트 메뉴에서 폴더로 열기를 선택하면 내부 파일을 탐색합니다. 새 파일에서 프로젝트 유형을 선택하면 템플릿이 초기화됩니다.

`resourceKind(useStudio(), item)` · `match.dir = false` (파일) · `match.dir = true` + `project.types` (프로젝트 폴더)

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

플러그인별 설정, 캐시 및 데이터에는 `pluginStorage(useStudio(), area)`를 사용합니다. 호스트가 위치와 소유자를 결정합니다. 자격 증명을 저장하지 마세요.

`config | cache | data` · `services: ["pluginStorage"]` · `permissions: ["plugin.storage.read", "plugin.storage.write"]` · `studio docs sdk pluginStorage --json`

## 프로젝트 식별과 뷰어 기능

`project.types`에 디렉터리 확장자와 `identify`를 선언합니다. `allFiles`, `anyFiles`, `allDirectories`는 바로 아래의 모든 파일, 파일 중 하나, 모든 디렉터리를 각각 요구합니다. `list`의 `item.projectState`와 `item.projectType`을 확인하고 `resource.views`에 `projectType`과 `viewerCapabilities`를 선언합니다. `resolveViewer`에서 `reason`과 `diagnostics`를 확인합니다. `ViewerSwitcher` 사용 시 `consumes`에 `layout.open-settings`를 추가합니다. 기능 선언은 권한을 부여하지 않습니다.

```json
[
  {"slot":"project.types","id":"book","match":{"dir":true,"extensions":[".book"]},"identify":{"allFiles":["index.json"]}},
  {"slot":"resource.views","id":"book","match":{"dir":true,"extensions":[".book"]},"projectType":"demo:book","viewerCapabilities":{"preview":true,"edit":false,"convert":true,"export":true},"render":true}
]
```

### .ax 프로젝트 및 작업 상태

프로젝트 상태는 `index.json`의 `project.status`에만 저장하며 생성 양식, 설정 및 카드에서 공유합니다. 작업의 `column`은 고정된 세 열 중 하나입니다. 작업을 이동해도 프로젝트 상태는 바뀌지 않습니다.

`todo` · `in-progress` · `done`

고정 열 ID는 이름과 완료 표시보다 우선합니다. 프로젝트 상태를 인식할 수 없으면 카드와 SDK는 파일을 변경하지 않고 기본값을 표시합니다. 프로젝트 설정을 저장하기 전에 유효한 상태를 선택하세요.

`document.get-board`에는 `project.tasks.read`와 `project.info.read`가 필요합니다. status는 프로젝트 상태이고 revision은 보드용입니다. 상태 변경에는 get-project-status의 revision을 사용하세요.

작업 조회는 `project.tasks.read`로 `list-tasks` 또는 `get-board-summary`를 사용합니다. 작업 변경에는 `project.tasks.write`도 필요합니다. 상태 변경에는 `project.info.read`와 `project.info.write`가 필요합니다. 초기값을 읽고 프로젝트와 보드 변경을 각각 구독한 뒤 알림이 오면 다시 읽으세요. 열린 보드에서 삭제를 요청하면 true는 접수만 의미합니다. 취소 시 작업은 유지됩니다. `get-task`로 확인하세요.

```tsx
useExtensionEvent('document.status-changed', refreshStatus, onError, { project })
useExtensionEvent('document.board-changed', refreshTasks, onError, { project })
const actions = useExtensionActions()
const requestDelete = () => actions.run('document.delete-task', {
  path: project, id, expectedRevision: board.revision,
})
```

## 필요한 기능만 조회

studio docs service document.list-tasks --json 명령으로 계약을 확인합니다. consumes에 전체 ID를 선언하고 필요한 permissions만 요청합니다. useExtensionEvent 알림 후 다시 읽고 저장 시 expectedRevision을 전달합니다. 독립 프로젝트에서 타입과 권한 거부를 검증합니다.

## 마인드맵 뷰어 API

파일은 프로젝트 폴더용 mindmap, XMind·FreeMind·OPML용 mindmap.exchange, Markdown 선택 뷰어 mindmap.markdown을 제공합니다. 폴더 선언을 조회하려면 dir을 true로 설정하세요. 열기 전에 실제 프로젝트 유형과 권한을 확인하세요.

사용하는 API만 `consumes`에 선언합니다. `files.list-formats`, `files.list-viewers`, `files.detect-format` 및 `files.viewers-changed` 이벤트는 기본적으로 파일을 대상으로 합니다. 폴더에는 `{ "dir": true }`를 전달합니다. 확장자는 후보만 알려 줍니다. `explorer.projects.read` 권한으로 `explorer.list-projects`를 호출하여 `projectType`이 `files:mindmap`이고 진입점이 `map.json`인 프로젝트를 확인합니다. 같은 확장자의 파일과 빈 폴더는 제외됩니다. `files.get-capabilities`는 권한을 부여하지 않습니다. 사용자 조작 시에만 `explorer.tabs.run` 및 `read` 권한으로 `explorer.open-with`를 호출합니다. 외부 형식은 사본으로 변환해 편집합니다. `mindmap`을 플러그인 ID로 사용하거나 매핑을 직접 변경하지 마세요.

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

## 중첩 iframe의 전역 대화 상자

아래 필드를 `plugin.json`에 병합합니다. 사용자 동작으로 `@studio/ui`의 `GlobalPrompt`를 열고 `onConfirm`, `onCancel`, `onError`에서 닫습니다.

```json
{
  "consumes": ["layout.show-prompt"],
  "permissions": ["layout.prompts.run"]
}
```

`@studio/sdk`의 `useExtensionActions()`로 `layout.show-prompt`를 호출하면 `confirmed`, `value`, `choice`를 받습니다. 취소와 권한 거부를 구분하고 한 번에 하나만 요청합니다. 암호, 토큰, 보호된 원문은 보내지 마세요.

## 리소스 생성 및 변환

resource.types에 match와 create(schema, uiSchema, template)를 정의합니다. consumes에 각 서비스를 선언하고 read 및 write 권한을 요청합니다. values는 JSON 문자열입니다. 변환에는 두 서비스가 필요합니다. 사용자 확인 후에만 files.upgrade-mindmap을 호출하며 충돌 시 다시 읽습니다.

`explorer.list-resource-types`의 `extensions`는 보기용 확장자도 포함합니다. 생성할 때는 `createExtensions`를 확인합니다. Files는 `.mdx`도 표시하지만 Markdown 생성기는 `.md`만 등록합니다. 기존 경로는 `explorer.resolve-resource`로 조회하고 `useSlotMappings`의 행은 `slot`, `ctx.item.dir`, `type`으로 구분합니다. `exampleConsumes`는 예제에 필요한 추가 서비스이며 권한을 부여하지 않습니다.

`explorer.create-file`, `explorer.create-project`, `explorer.request-create`로 새 파일 창을 엽니다. 호스트는 `resource.types` 양식을 `@studio/ui`의 `DialogForm`과 `SchemaForm`으로 표시합니다. 파일 템플릿에서 사용자 확장자를 유지하려면 미리보기와 생성 시 다음 값을 지정합니다 `type`, `dir: false`, `useFileName: true` (`explorer.preview-create`, `explorer.create-resource`).

- `explorer.list-resource-types`, `explorer.get-resource-type`, `explorer.resolve-resource`, `explorer.list-creators`, `explorer.get-create-schema`, `explorer.request-create`
- `resource.converters` → `explorer.list-converters`, `explorer.import-resource`, `explorer.export-resource`, `explorer.convert-resource`
- `files.validate-mindmap`, `files.list-topics`, `files.get-topic`, `files.get-topic-path`, `files.search-topics`
- `files.create-topic`, `files.update-topic`, `files.move-topic`, `files.duplicate-topic`, `files.reorder-topics`, `files.delete-topic`, `files.batch-topics`
- `files.active-mindmap`, `files.selected-topic`, `files.mindmap-changed`, `files.topic-selection-changed`, `files.mindmap-view-changed`


```json
{"slot":"resource.types","id":"note","title":"Note","match":{"dir":false,"extensions":[".note"]},"create":{"schema":{"type":"object","required":["title"],"properties":{"title":{"type":"string","maxLength":100}}},"uiSchema":{"title":{"defaultFrom":"name"}},"template":{"$text":"# {title}"}}}
```

텍스트, Markdown 및 대화형 문서를 만들 때 values를 생략합니다. 마인드맵은 중심 주제로 시작하며 버전을 확인한 후 하위 주제를 추가합니다.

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

### 외부 플러그인과 리소스 양식

explorer.get-create-schema 결과를 JSON.parse로 읽고 @studio/ui의 SchemaForm에 전달합니다. values에는 직렬화한 입력을 넣습니다. useSlotMappings로 기본값을 읽으며 변경은 사용자 설정에서만 합니다. type 또는 dir과 path를 지정합니다.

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

### 변환 권한과 주제 버전

consumes에 Explorer와 변환 서비스를 모두 선언합니다. explorer.list-converters로 service를 확인하고 converter로 공급자를 지정합니다. 최신 revision을 expectedRevision에 전달합니다. VERSION_CONFLICT 발생 시 다시 읽고 검토합니다. 이전 맵은 사용자 확인 후 files.upgrade-mindmap을 호출합니다.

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


## 중첩 뷰의 사용자 지정 양식

플러그인에 `layout.overlay`와 `surface: "overlay"`, `render: true`를 선언합니다. `provides`에 `kind: "action"`, `runtime: "view"`, `visibility: "private"`, 동일한 `id`와 `command`, 객체 입출력 스키마를 지정합니다.

호출 뷰에서 `useOverlayLauncher`를 사용하고 오버레이에서 `useOverlayForm`과 `@studio/ui`의 `Modal`을 사용합니다. 검증 후 `request.submit(result)`를 호출합니다. 취소 시 `request.cancel()`로 null을 반환합니다. 비동기 작업은 `request.signal`을 사용합니다.

공개 설정은 usePluginSettings(owner).snapshot(key)의 revision을 전달하고 set(key, JSON.stringify(value), revision)으로 저장합니다. 비밀 정보는 저장하지 마세요. 파일은 fileSystem(useStudio()).write(path, text, revision)으로 수정하고 다시 읽습니다. 충돌 시 초안을 유지하고 저장 성공 후 request.submit(result)을 호출합니다.

저장 권한과 버전을 별도로 확인하세요. 민감한 정보는 전송하지 마세요.

## 다국어 문서

기본 영어 문서 index.mdx 옆에 index-zh.mdx 또는 index-zh-CN.mdx를 추가하세요. 플러그인 설정의 인터페이스 언어 따르기는 기본으로 켜져 있으며 지역 언어, 기본 언어, 원본 순으로 선택합니다. 끄면 원본을 사용합니다. 유효한 플러그인 경로가 index.json의 entry보다 우선합니다. docs/home.mdx에는 docs/home-ko.mdx를 사용하세요. MDX만 지원하며 자동 번역하지 않습니다. 표시된 파일을 편집하고 명시한 경로와 원래 설정을 유지하세요. 캔버스, 보드, 자료를 공유하고 모든 언어를 함께 내보냅니다.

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

언어 따르기를 끄면 원본이 표시됩니다. 편집 내용을 저장한 뒤 전환하며 직접 연 파일의 경로는 유지됩니다. 자동 선택에는 src 없는 Program 노드를 쓰고 원본은 유지하세요. index-zh-CN.mdx와 index-zh_CN.mdx처럼 같은 언어의 후보가 여러 개면 해당 언어를 건너뜁니다.

언어 따르기가 꺼져도 list-document-languages는 프로젝트 상대 경로를 반환합니다. resolve-document-entry의 matchedLanguage가 빈 문자열이면 원본입니다. 두 서비스는 메타데이터만 제공합니다. 편집 시작 시점의 경로와 버전으로 저장하세요.

## 단축키

contributes.keybindings에 플러그인 ID로 시작하는 ID, title, keys, scope를 선언합니다. useKeybinding으로 global은 layout.overlay에, view는 현재 뷰에 등록합니다.

`studio docs keybindings --json`

기본 단축키는 `primary` 또는 `keys`, 보조 단축키는 `secondary`(예시 `Leader J`)로 선언합니다. 처리기는 한 번만 등록하고 프로젝트의 두 매핑과 접두 키를 확인하세요.

Plugin authorization · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

macOS에서 요청 시에만 `studio app install`을 실행하세요. 처음 실행하거나 기본 폴더가 없으면 폴더를 선택하세요. `studio`로 추가하고 사이드바에서 직접 전환하세요. 테스트에는 `--no-open`을 사용하세요.

`studio app start --window -w .`은 WebKit 창을 열고 `--browser`는 브라우저를 엽니다. `studio app status`의 주소로 독립 페이지를 열 수 있습니다.

`studio status --all --json`으로 인스턴스를 확인하고 필요하면 `-p PORT`로 선택하세요. `studio open "docs/report.md" --no-open --json`의 `resources[0].url`을 Codex 내장 브라우저에서 열어 실제 화면을 확인하세요. 기존 탭은 바뀌지 않습니다. 재시작 후에는 링크를 다시 받으세요.

뷰의 표시 상태는 `useViewLifecycle()`로 확인하고 민감하지 않은 조회 결과는 `useQuery`로 재사용합니다. 제공자는 `useExtensionEvents().emit`으로 선언한 변경을 알립니다. 구독자는 `consumes`에 ID를 선언하고 `invalidateOn`을 지정합니다.
