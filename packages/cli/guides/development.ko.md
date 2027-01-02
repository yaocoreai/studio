---
name: studio-development
description: Studio 플러그인을 개발, 디버깅 및 패키징하고 슬롯에 기능을 등록한 후 권한을 확인합니다.
---

# 플러그인 개발

사용자 지정 파일 및 디렉터리 형식의 파싱, 편집, 저장 및 버전 충돌 처리에 대한 전체 영어 예제는 `studio extension skill studio/custom-formats.md`로 확인하세요.

## 설계 원칙과 구현 위치 결정

파일과 디렉터리는 리소스이며 플러그인이 용도를 정의합니다. Markdown, HTML, JSON을 우선 사용합니다. 선택적 뷰어가 없어도 권한과 필터가 허용하는 범위에서 기본 탐색을 유지합니다.

1. OS, 브라우저, npm과 기존 프로젝트 의존성을 먼저 활용합니다. 복잡한 앱은 독립적으로 실행하고 컴포넌트, 서비스 또는 프록시로 연결합니다.
2. 데이터와 쓰기 규칙을 관리하는 플러그인을 확장합니다. Dashboard는 위젯을 배치하고 CX는 작업을 표시하고 카드를 이동합니다.
3. 기능을 독립적으로 비활성화해야 할 때 플러그인을 분리합니다.
4. 공개 계약을 재사용합니다. 새 계약은 제공자와 사용자의 구체적인 요구가 있을 때만 만들고 권한, 오류, 제공자가 없을 때의 동작을 기록합니다.
5. 범용 확장 기능이 부족한 경우에만 이유를 밝히고 코어를 변경합니다. 업무 규칙과 플러그인 ID는 코어에 넣지 않습니다.

기본 제공자를 끄고 같은 권한을 가진 독립 플러그인으로 공개 SDK를 통한 대체, 접근 거부, 제거 시 정리를 검증합니다. 대체가 불가능하면 설계상 원인을 조사합니다.

## 실행 방식과 적용 범위

현재 폴더는 `stu .`으로 엽니다. `stu client list`로 확인하고 `stu client use ID`로 선택한 뒤 `stu client start`로 실행합니다. 저장된 폴더는 `stu launcher list`, 실행 중인 세션은 `stu status --all --json`으로 확인합니다. 프로젝트 스크립트는 `stu run NAME`으로 실행합니다. `stu .` 실행 후 같은 폴더에서 `stu proxy list`를 실행합니다. 서비스는 `npm run dev`로 시작합니다. 프로젝트 의존성은 자동 설치하지 않습니다.

프로젝트 패키지는 package.json의 studio.plugins에 선언하고 `stu list --json`으로 확인합니다. `stu extension create ID --local --json`이 반환한 소스 경로를 편집합니다. 배포 상태는 사용자 폴더에 저장됩니다. 네이티브 클라이언트는 사용자 범위에서만 등록하고 코드를 검토합니다. 클라이언트 승인은 `stu client revoke ID`, 폴더 신뢰는 `stu trust revoke .`으로 취소합니다.

clientView로 화면을 등록하고 clientSessions로 세션을 찾은 뒤 navigateTo로 전환합니다. 서명된 제품에서 createClient(product, sdk)는 네이티브 창을 여는 openSession(session)을 반환할 수 있습니다. launchUrl 티켓은 공개하지 마세요. Studio 저장소에서 `npm run test:mac:orbit`으로 독립 클라이언트를 검증합니다.

모든 폴더에서 `studio .`을 실행할 수 있습니다. package.json의 studio 필드에서 plugins 및 applications를 선택적으로 선언합니다. 기존 명령은 `studio run dev`, 로컬 소스는 `studio link ./tools/outline`을 사용합니다. 신뢰한 코드는 사용자 권한으로 실행됩니다. 계약 전용 플러그인은 contractNamespace를 선언할 수 있습니다. 가상 리소스의 경계는 !/입니다.

계약 전용 플러그인(`contracts`)은 플러그인 계약에 표시합니다. 한 종류의 슬롯(`ui.languages`, `ui.themes`, `ui.icons`, `ui.fonts`)에만 기여하는 팩은 모양에서 관리합니다. 같은 슬롯의 여러 항목은 한 팩으로 집계합니다. 설정, 실행 코드 또는 여러 기능이 있는 플러그인은 사이드바에 남습니다. 비활성화된 팩도 검색하거나 `pluginId`를 지정한 `layout.open-settings`로 열 수 있습니다.

기본 프리셋의 모든 플러그인은 `package.json`에 `studio.description`을 지정해야 합니다. 외부 플러그인에서는 선택 사항입니다. 사용자가 할 수 있는 일을 짧은 영어 한 문장으로 설명하고 그 문장을 키로 사용해 영어를 포함한 모든 언어 팩에 번역을 추가합니다. 설정의 도구 설명, 검색, 상세 화면에서 공유하며 사용 절차와 스킬 요약은 별도로 관리합니다.

package.json에서 `skill`로 가이드를 선언합니다. `"proactiveSkill": true`를 추가하면 AI 스킬에 스위치가 표시되며 사용자가 프로젝트 지침에 요약을 포함할지 선택할 수 있습니다.

검토 후 `studio extension deploy ID --yes --json`을 실행합니다. 미리보기만 필요하면 `studio extension dev ID --yes --json`을 사용합니다. 신뢰한 일반 로컬 빌드는 자동 실행됩니다. 요청할 때만 승인합니다. Mac 앱에는 터미널이 필요하지 않습니다. 비밀번호를 요청하지 마세요. 미리보기는 교체, 같은 ID 배포 또는 종료 시까지 유지됩니다. 연결된 탭에서 `studio open PATH --verify --json`으로 뷰의 가시성 보고를 확인하고 상호작용은 별도로 테스트하세요.

기본 범위는 프로젝트입니다. 승인 전에 소스와 종속 항목을 검토하세요.

`studio extension list --skills --json` · `studio extension list --sources --json` · `studio extension create inspector` · `studio extension dev inspector --dry-run` · `studio extension deploy inspector --dry-run` · `studio extension create vendor --standalone`

`@studio/sdk` · `@studio/sdk/server` · `parseResourceRange(uri)` · `formatResourceRange(uri, range)` · `readTextRange(text, range)` · `replaceTextRange(text, range, replacement)`

`@studio/sdk` → `resourceAddress`, `fileSelection`, `aiInstructions`. `@studio/ui` → `ResourceStatus`, `ResourceProperties`, `resourceCopyActions`, `menuGroups`. Explorer → `file.menu`, `folder.menu`, `project.menu`, `resource.menu`, `resource.properties`. Files → `file.status`.

`studio extension skill studio/skill.md`


explorer.canvas와 explorer.difference는 탭 아래에 단일 보기를 표시합니다. 파일 내용은 전달되지 않습니다. 자체 권한으로 탭과 파일을 조회하세요.

제목 위치는 `item.fragment`로, 반복 이동은 `item.navigationId`로 확인합니다. 두 값을 저장하지 마세요.

`project.types`에 `linkFiles: true`를 선언하면 프로젝트에서 파일 링크를 엽니다. `item.linkedFile`과 `item.navigationId`는 이동할 때만 사용하고 저장하지 않습니다.

## UI 디자인 패턴

`@studio/ui`와 테마 변수를 사용합니다. 모양 설정에서 컴포넌트 표시를 켜고 디자인 패턴을 엽니다. `studio docs ui PreferenceRow --json`으로 속성을 확인합니다.

- `SettingsExample`. `settings.content`에서 `PreferenceGroup`으로 관련 설정을 묶습니다. 적용 범위는 `description`, 각주는 `footer`에 둡니다. 스위치는 `PreferenceSwitch`, 왼쪽 설명과 오른쪽 컨트롤은 `PreferenceRow`, 조밀한 목록은 `compact`를 사용합니다.
- `ResultsExample`. 로딩 중에는 `LoadingState`, 오류에는 복구 동작이 있는 `ErrorState`, 성공했지만 결과가 없을 때만 `EmptyState`를 사용합니다. `Disclosure` 안에서는 `compact`를 사용합니다. 영역 상태는 `ViewState`, 필드 피드백은 `InlineMessage`로 표시합니다. 화면이 닫히면 진행 중인 작업을 정리합니다.
- 쉼표로 구분한 이름은 `TagInput`의 `value`와 `onChange`로 관리합니다. Enter, 쉼표, 여러 줄 붙여넣기로 태그를 추가하고 저장 전 입력 중인 값도 검증하세요.
- `ActionsExample`. `Button`의 주요 동작에는 `primary`, 단독 동작에는 `outline`, 도구 모음에는 `ghost`를 사용합니다. `IconButton`에 레이블을 지정하고 삭제는 `ConfirmDialog`로 확인합니다. 좁은 행에서 독립 버튼의 긴 번역 문구를 줄바꿈하려면 `<Button variant="outline" wrap>`을 사용하세요.

문구를 번역하고 키보드, 포커스 복귀, 좁은 화면, 밝고 어두운 테마, 읽기 전용 및 공급자 부재를 확인합니다. 색상이나 호버에만 의존하지 않습니다.

## 구현과 배포

1. 슬롯 제공자, 기여 ID, 입력, 권한을 검사하는 위치, 의존성이 없을 때의 동작을 확인합니다. `docs/runtime.mx/en.mdx`, 공개 SDK와 제공자의 매니페스트를 확인합니다. 고유한 ID를 사용하고 공식 프리셋은 그대로 유지합니다.
2. [명령 플러그인 템플릿](templates/command-ko/package.json) 폴더를 복사하고 패키지 이름, ID, 제목 및 명령을 바꿉니다. `package.json` 최상위에 name과 version을 작성하고 플러그인 설정은 studio에 넣습니다. 필요한 권한과 서비스만 선언합니다.
3. `contributes.slots`에 화면을 등록합니다. 홈 카드는 `dashboard.widgets`, 설정은 `settings.content`를 사용합니다. 공개 화면을 교체하려면 동일한 슬롯과 기여 ID에 `render`를 true로 설정하고 별도로 권한을 요청합니다. React 화면에는 `@studio/ui`와 `@studio/sdk/react`를 사용합니다. `entry`와 `viewBundle`을 선언하고 등록 순서를 매니페스트와 맞춘 후 개발 의존성을 설치하고 `studio extension build <dir>`을 실행합니다. 프로젝트 플러그인은 `studio extension create <id>`로 생성합니다.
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

`config | cache | data` · `services: ["pluginStorage"]` · `studio docs sdk pluginStorage --json`

## 프로젝트 식별과 뷰어 기능

`project.types`에 디렉터리 확장자와 `identify`를 선언합니다. `allFiles`, `anyFiles`, `allDirectories`는 바로 아래의 모든 파일, 파일 중 하나, 모든 디렉터리를 각각 요구합니다. `list`의 `item.projectState`와 `item.projectType`을 확인하고 `resource.views`에 `projectType`과 `viewerCapabilities`를 선언합니다. `resolveViewer`에서 `reason`과 `diagnostics`를 확인합니다. `ViewerSwitcher` 사용 시 `consumes`에 `layout.open-settings`를 추가합니다. 기능 선언은 권한을 부여하지 않습니다.

```json
[
  {"slot":"project.types","id":"book","match":{"dir":true,"extensions":[".book"]},"identify":{"allFiles":["index.json"]}},
  {"slot":"resource.views","id":"book","match":{"dir":true,"extensions":[".book"]},"projectType":"demo:book","viewerCapabilities":{"preview":true,"edit":false,"convert":true,"export":true},"render":true}
]
```

### CX · 보드 작업

CX는 대시보드에 미완료 작업을 표시합니다. 캔버스 이름을 누르면 캔버스가 열리고 제목을 누르면 카드로 이동합니다. 상태를 바꾸면 카드가 이동하며 완료된 작업은 목록에서 사라집니다.

작업 상태는 카드의 `column`에만 기록합니다. `canvas.get-board`에는 `project.tasks.read`가 필요하며 쓰기에는 `project.tasks.write`와 index.json의 최신 리비전이 필요합니다. 변경 시 다시 읽고 삭제는 `get-task`로 확인하세요.

`todo` · `in-progress` · `done`

```tsx
useExtensionEvent('canvas.board-changed', refreshTasks, onError, { project })
const actions = useExtensionActions()
const requestDelete = () => actions.run('canvas.delete-task', {
  path: project, id, expectedRevision: board.revision,
})
```

## 필요한 기능만 조회

studio docs service canvas.list-tasks --json 명령으로 계약을 확인합니다. consumes에 전체 ID를 선언하고 필요한 permissions만 요청합니다. useExtensionEvent 알림 후 다시 읽고 저장 시 expectedRevision을 전달합니다. 독립 프로젝트에서 타입과 권한 거부를 검증합니다.

## 마인드맵 뷰어 API

파일은 프로젝트 폴더용 mindmap, XMind·FreeMind·OPML용 mindmap.exchange, Markdown 선택 뷰어 mindmap.markdown을 제공합니다. 폴더 선언을 조회하려면 dir을 true로 설정하세요. 열기 전에 실제 프로젝트 유형과 권한을 확인하세요.

사용하는 API만 `consumes`에 선언합니다. `files.list-formats`, `files.list-viewers`, `files.detect-format` 및 `files.viewers-changed` 이벤트는 기본적으로 파일을 대상으로 합니다. 폴더에는 `{ "dir": true }`를 전달합니다. 확장자는 후보만 알려 줍니다. `explorer.projects.read` 권한으로 `explorer.list-projects`를 호출하여 `projectType`이 `files:mindmap`이고 진입점이 `map.json`인 프로젝트를 확인합니다. 같은 확장자의 파일과 빈 폴더는 제외됩니다. `files.get-capabilities`는 권한을 부여하지 않습니다. 사용자 조작 시에만 `read` 권한으로 `explorer.open-with`를 호출합니다. 외부 형식은 사본으로 변환해 편집합니다. `mindmap`을 플러그인 ID로 사용하거나 매핑을 직접 변경하지 마세요.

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

## 중첩 iframe의 전역 대화 상자

아래 필드를 `package.json`에 병합합니다. 사용자 동작으로 `@studio/ui`의 `GlobalPrompt`를 열고 `onConfirm`, `onCancel`, `onError`에서 닫습니다.

```json
{
  "studio": { "consumes": ["layout.show-prompt"] }
}
```

기본 레이아웃 예제입니다. 다른 공급자의 작업 ID 또는 버전이 있는 계약을 `studio.consumes`에 선언하고 `GlobalPrompt.action` 또는 `ViewerSwitcher.settingsAction`에 전달하세요.

`@studio/sdk/react`의 `useExtensionActions()`로 `layout.show-prompt`를 호출하면 `confirmed`, `value`, `choice`를 받습니다. 취소와 권한 거부를 구분하고 한 번에 하나만 요청합니다. 암호, 토큰, 보호된 원문은 보내지 마세요.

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

CX는 무한 캔버스와 작업 보드로 구성됩니다. 처음에는 전체를 표시하고 이후에는 위치와 배율을 복원합니다. 하위 폴더에도 CX를 중첩할 수 없습니다. File 노드의 `props.src`를 `./Manual.mx`로 지정하세요.

`Manual.mx/`에 `ko.md`, `en.mdx` 등을 직접 저장합니다. 설정 파일이나 전용 리소스 폴더는 필요 없습니다. 수동 선택, 인터페이스 언어, 동일 언어와 문자 체계, 이름순으로 읽을 수 있는 첫 언어 파일 순으로 선택합니다. CX와 MX는 디렉터리 전용입니다.

## 단축키

contributes.keybindings에 플러그인 ID로 시작하는 ID, title, keys, scope를 선언합니다. useKeybinding으로 global은 layout.overlay에, view는 현재 뷰에 등록합니다.

`studio docs keybindings --json`

기본 단축키는 `primary` 또는 `keys`, 보조 단축키는 `secondary`(예시 `Leader J`)로 선언합니다. 처리기는 한 번만 등록하고 프로젝트의 두 매핑과 접두 키를 확인하세요.

Plugin authorization · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

요청 시에만 `studio launcher install`을 실행합니다. `stu`는 도움말, `stu .`는 브라우저를 엽니다. Launcher에서 폴더를 선택합니다.

`studio launcher start --window -w .`은 WebKit 창을 열고 `--browser`는 브라우저를 엽니다. `studio launcher status`의 주소로 독립 페이지를 열 수 있습니다.

`studio status --all --json`으로 인스턴스를 확인하고 필요하면 `-p PORT`로 선택하세요. `studio open "docs/report.md" --no-open --json`의 `resources[0].url`을 Codex 내장 브라우저에서 열어 실제 화면을 확인하세요. 기존 탭은 바뀌지 않습니다. 재시작 후에는 링크를 다시 받으세요.

뷰의 표시 상태는 `useViewLifecycle()`로 확인하고 민감하지 않은 조회 결과는 `useQuery`로 재사용합니다. 제공자는 `useExtensionEvents().emit`으로 선언한 변경을 알립니다. 구독자는 `consumes`에 ID를 선언하고 `invalidateOn`을 지정합니다.

## 프로젝트 개인정보 보호

project.types의 선택 항목 `resourceCapabilities["privacy.resource"]`로 바로 아래 파일의 작업을 지정합니다. children은 한 단계 아래 프로젝트의 규칙에 위임합니다. 선언하지 않으면 프로젝트 개인정보 메뉴가 숨겨집니다. 개별 파일 명령은 독립적입니다.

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

contracts에서 계약을 정의하고 provides의 implements로 구현합니다. consumes에 계약 ID와 버전을 지정합니다. 설정에서 제공자를 변경할 수 있습니다.

`studio docs contracts --json`

ctx.provide(name, binding, version)은 선택한 공급자를 따릅니다. JS, MJS, TS 및 web.transform은 stu preview open용 mount(root)를 내보낼 수 있습니다.

DOM 뷰는 @studio/sdk 및 @studio/sdk/dom을, React 훅은 @studio/sdk/react를 사용합니다. runtime server와 system.native.run을 선언한 npm 패키지는 stu . 에서 개별 승인 후 사용자 권한으로 실행됩니다. stu trust revoke . 실행 후 다시 시작해 승인을 취소합니다.

`stu extension create sample --dom`으로 React가 필요 없는 DOM 플러그인을 만듭니다.

stu host use 패키지로 전역 npm 호스트를 선택합니다. 기존 인증기로 승인한 뒤 다시 시작하세요. 모든 프로젝트에 전체 권한이 부여됩니다.

`stu host list` · `stu host remove ID`

기본적으로 운영체제 인증을 사용합니다. 설정에서 별도 비밀번호로 변경할 수 있습니다. 보관함은 독립적입니다. 제공자는 capabilities 및 verify를 내보냅니다.

## 번역 범위 확인

`@studio/sdk/react`의 `useTranslation()`에 고정된 영어 키를 전달합니다. 제목, 설명, 확장 항목, 접근성 레이블과 메시지 전체를 번역합니다. `{count}` 등은 번역 후 치환하며 ID와 사용자 데이터는 변경하지 않습니다. 기본 제공 플러그인은 en, zh-CN, de, ja, ko의 `languages/<locale>/package.json`을 갱신합니다. 외부 `ui.languages`는 일부 항목만 재정의할 수 있습니다.

`node --test tests/integration/language.test.mjs tests/integration/translation-coverage.test.mjs`

## ResourceView · CX / MX

CX에는 index.json만 필요하며 자료는 File 노드로 추가합니다. MX는 본문 도구 모음에서 언어를 선택하고 자동 선택으로 돌아가면 설정을 지웁니다. 링크와 저장에는 실제 파일 경로를 사용합니다. 두 플러그인은 독립적입니다. 사용자 정의 뷰는 viewerCapabilities.embed 및 ResourceView의 container, item, presentation.selector, onSelectOption을 사용합니다. inlineToolbar를 선언하면 저장하지 않은 변경 사항을 처리한 후 returnViewResult를 호출합니다. 예제는 tests/fixtures/variant-view에 있습니다.
