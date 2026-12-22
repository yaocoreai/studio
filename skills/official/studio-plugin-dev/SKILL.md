---
name: studio-plugin-dev
description: Develop, debug and package Studio plugins, register slot contributions and verify permissions.
---

# Plugin development

Match tasks against names and descriptions in the root `AGENTS.md`. Run `studio skill show <id>` only for a match. Descriptions are limited to 120 characters. Use public, non-sensitive metadata. The index omits skill bodies, installation paths and plugin catalogs. Keep `studio skill active --json` for diagnostics.

Selection, deselection, enabling, disabling, updates, rollback and uninstall refresh the active index in the current workspace. An empty selection keeps the markers. Keep personal instructions outside the managed block. Global changes never scan other workspaces. Other connected projects refresh their existing index on the next writable launch without another `studio init`. Unconnected projects, read-only sessions, dry runs and plugin previews skip this write. Unchanged indexes keep their timestamps. Uninstall removes the index entry and preserves the project selection. Use matching environment flags for refresh and retrieval.

Open the extension directly under Skills or Plugins. Verify the type, distribution (Official, Community or Self-maintained) and installation scope. Development previews and deployments are self-maintained. Ordinary packages are community extensions. For matching IDs of the same type, verify one project entry, the overridden global version and no fallback when disabled. Preview, connect and select from the skill details. Plugin toggles affect the owning environment. Labels grant no trust.

workspace.canvas and workspace.difference each host one view beneath the tabs. Neither passes file content. Query tabs and files with your own permissions.

Use `item.fragment` for a heading and `item.navigationId` to detect repeat visits. Keep both transient. The built-in link relay is private to official views.

## Choose the development and delivery scope

- Studio resolves the user home directory to its real path before locating `~/.studio`. The environment directory itself must be a real directory.
- Use `--global` for personal plugins in `~/.studio/development/plugins/<id>/` and `--local` for project plugins in `./.studio/development/plugins/<id>/` at the workspace root. Respect the requested scope even when an ID exists in another environment.
- Run this example at the workspace root. For a personal plugin replace every `--local` with `--global` and use `~/.studio/development/plugins/outline` as the npm prefix. For existing sources skip creation and pass an explicit directory such as `./outline` to dev and deploy.
- Review the source, dependencies, permissions, services and target. A dry run checks manifests, required plugins and entry paths without building. Keep source separate from installed files. Use `--yes` only for trusted builds. Preview uses actual workspace permissions, so test with synthetic files. Do not deploy when only development or preview was requested.

```sh
studio plugin create outline --local
npm --prefix ./.studio/development/plugins/outline install
studio plugin dev outline --local --dry-run
studio plugin dev outline --local --yes
# Ctrl+C
npm --prefix ./.studio/development/plugins/outline run typecheck
studio plugin deploy outline --local --dry-run
studio plugin deploy outline --local --yes
studio plugin info outline --local
```

Verify saves, conflicts, recovery after a broken build, unsaved edits and narrow layouts. Review and reauthorize changed permissions or services. Redeploy to update and use `studio plugin rollback outline --local --dry-run` to inspect rollback. Local delivery needs no publication. Use packaging and installation below only for distribution.

## Implementation and distribution

1. Identify the slot provider, contribution ID, input context, permission checks and behavior when dependencies are missing. Check the current `docs/runtime.ai/index.mdx`, public SDK and provider manifest. Use a unique plugin ID and leave the official preset intact.
2. Copy the [command plugin template](templates/command/plugin.json) directory into a new folder. Replace the package name, ID, title and command. The template responds only to an explicit command. Set `studio.manifest` in `package.json` to `plugin.json` and keep both versions in sync. Declare only the permissions and services you need.
3. Register views in `contributes.slots`. Use `dashboard.widgets` for home cards and `settings.content` for settings. To replace a public view, match its slot and contribution ID, set `render` to true and request permissions separately. React views use `@studio/ui` and `@studio/sdk`. Declare `entry` and `viewBundle`, and keep contribution order consistent with the manifest. Start a project plugin with `studio plugin create <id>`. Install its development dependencies and run `studio plugin build <dir>`. Use project.types, project.templates, resource.views and projectFiles.
4. Use host file services and filters. Deny access when checks fail. Do not read another plugin’s DOM, import internal sources or access the disk directly. Release subscriptions, views, timers and background tasks on deactivation.
5. Run `npm pack --dry-run` in the package folder to check entry points, then run `npm pack`. In a temporary HOME and test workspace, run `studio plugin install ./package.tgz --local` and `studio doctor --local`. Test before and after authorization, missing optional dependencies, repeated activation, recovery after uninstall and narrow-screen scrolling. Check versions, package contents and permission changes. Publish only on explicit request.

## Discover contracts on demand

Check `studio plugin interfaces <id> --json` for availability, offered slots and contributions. Ask for one signature with `studio docs sdk projectFiles --json` or `studio docs ui Button --json`. Find examples under Settings → General → Help.

Declare exposes.slots and render Slot. Request host operations in services. Publish a host command and input/output schemas in provides. Declare consumes before calling useExtensionServices().call. Limit exposes.settings to public scalars. Request owner.key:read and :write separately in consumesSettings. Read before writing with usePluginSettings, unsubscribe on teardown, and test disabled, unauthorized, conflicting and read-only cases. Compare actual calls with Developer interfaces in Settings.

Use `pluginStorage(useStudio(), area)` for per-plugin configuration, cache and data. The host resolves the location and identity. Never store credentials or revealed content.

`config | cache | data` · `services: ["pluginStorage"]` · `permissions: ["plugin.storage.read", "plugin.storage.write"]` · `studio docs sdk pluginStorage --json`

## Exclusive slots and viewers

A resolved `project.types` contribution defaults to `presentation: "package"`. Space shows one resource and Quick Open includes the project. Search skips its contents. Use `"folder"` for expandable projects with searchable children. Both retain `dir: true`. Open as folder changes only the current tab. Unrecognized directories remain browsable subject to file service permissions.

Space contributes a basic text editor and folder browser to `resource.views`. Limit `condition` to `item.dir` for a general viewer. Use `match.dir` and `match.extensions` for specific suffixes. A temporary choice takes precedence over a suffix preference, automatic suffix match, general preference and automatic general match, in that order. Role and order apply within each scope. Space uses `fallback`. Set All files and All folders independently under Settings → General → Type mappings.

Inspect the contracts below. In `exposes.slots`, the provider declares `mode: "single"`, `selectable: true` and `mapping.keys` (`["item.dir", "item.ext"]` for resources). Mount with `Slot`, enumerate with `registry.get` and resolve with `registry.resolve`. Multiple tools may coexist. File filters still run in sequence.

Add the following entry to `contributes.slots` and supply its view in the same entry order. Pick a distinct ID to avoid replacing an official view. After access and matching checks, precedence is temporary choice, user default, official primary, extension primary, editor, then fallback. Use order within each tier. The alternative role requires explicit selection or a user default. openWith can limit menu choices.

Mount files with `ResourceView`, inspect choices with `resolveViewer` and use `ViewerSwitcher` only in custom views. Call `requestViewer(owner, id)` only on a user gesture. Third parties may inspect `useSlotMappings` but cannot write defaults. Direct users to Settings → General → Type mappings. Test with fictional files, including unsaved edits, protected content, disabled plugins, reactivation and reset.

Official file trees and toolbars omit viewer menus. Show a single Preview or Edit action and prevent edits and writes in preview. Changing mode leaves type mappings unchanged. Open resources without an explicit viewer follow mapping changes after pending edits are saved. Test switching after save, persistence after reload and reset with synthetic files.

Files and folders with the same extension have separate defaults. Combine resource and status filters. Use Open as folder to browse project files. Select a project type under New file to initialize a template.

`resourceKind(useStudio(), item)` · `match.dir = false` (File) · `match.dir = true` + `project.types` (Project folder)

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
studio plugin slots workspace --json
studio plugin interfaces files --json
studio docs sdk resolveViewer --json
studio docs sdk useSlotMappings --json
studio docs ui ViewerSwitcher --json
```

## Project detection and viewer capabilities

Declare a directory extension and `identify` in `project.types`. `allFiles`, `anyFiles` and `allDirectories` require all files, any file and all directories respectively, among direct children only. Use `item.projectState` and `item.projectType` from `list`. Scope `resource.views` with `projectType` and declare `viewerCapabilities`. Inspect `reason` and `diagnostics` from `resolveViewer`. Add `layout.open-settings` to `consumes` for `ViewerSwitcher`. Capabilities grant no permissions.

```json
[
  {"slot":"project.types","id":"book","match":{"dir":true,"extensions":[".book"]},"identify":{"allFiles":["index.json"]}},
  {"slot":"resource.views","id":"book","match":{"dir":true,"extensions":[".book"]},"projectType":"demo:book","viewerCapabilities":{"preview":true,"edit":false,"convert":true,"export":true},"render":true}
]
```

### .ai project and task status

Store project status only in `studio.json` as `status`. Creation, settings and cards use this value. Each task has its own `column` in the fixed three-column board. Moving a task leaves project status unchanged.

`todo` · `in-progress` · `done`

A fixed column ID takes precedence over its label and completion flag. If a stored project status is unrecognized, cards and SDK reads show the default without changing the file. Choose a valid status in Project settings before saving.

The `interactive-document.get-board` service requires both `project.tasks.read` and `project.info.read`. Its status belongs to the project and its revision covers board writes only. Use the revision from get-project-status for project status changes.

For tasks alone use `list-tasks` or `get-board-summary` with `project.tasks.read`. Task mutations also require `project.tasks.write`. Status changes require `project.info.read` and `project.info.write`. Read initial values and subscribe separately to project and board changes. Read again on notification. Request deletion in the open board. A true result means the request was accepted. Cancellation keeps the task. Verify deletion with `get-task`.

```tsx
useExtensionEvent('interactive-document.status-changed', refreshStatus, onError, { project })
useExtensionEvent('interactive-document.board-changed', refreshTasks, onError, { project })
const actions = useExtensionActions()
const requestDelete = () => actions.run('interactive-document.delete-task', {
  path: project, id, expectedRevision: board.revision,
})
```

## Discover only the capabilities you need

Inspect a single contract with studio docs service interactive-document.list-tasks --json. Use action, event or context for the other kinds. Declare qualified IDs in consumes and request minimum permissions. Request UI through useExtensionActions. Read initial data and refetch on useExtensionEvent invalidation. Send expectedRevision and reconcile conflicts. Run studio docs types --output studio.generated.d.ts in a clean plugin project. Check denied access, read-only mode, disable and reload.

## Mind map viewer API

Files provides three viewers. Use mindmap for project folders, mindmap.exchange for XMind, FreeMind and OPML, and optionally mindmap.markdown for Markdown. Set dir to true to query folder declarations. Check the actual project type and permissions before opening.

Declare only calls you use in `consumes`. `files.list-formats`, `files.list-viewers`, `files.detect-format` and the `files.viewers-changed` event target files by default. Pass `{ "dir": true }` for folders. Extensions only identify candidates. With `workspace.projects.read`, use `workspace.list-projects` to confirm `projectType` is `files:mindmap` with entry `map.json`. A same-suffix file or empty folder is not a project. `files.get-capabilities` grants no permissions. Call `workspace.open-with` only on a user gesture with `workspace.tabs.run` and `read`. Convert external formats to a copy before editing. Never use `mindmap` as a plugin ID or write mappings directly.

```json
{
  "consumes": ["files.detect-format", "files.get-capabilities", "workspace.open-with"],
  "permissions": ["workspace.tabs.run", "read"]
}
```

```tsx
const services = useExtensionServices()
const actions = useExtensionActions()
const inspectFolder = () => services.call('files.detect-format', { name: 'Trip.mindmap', dir: true })
const inspectViewer = () => services.call('files.get-capabilities', { owner: 'files', id: 'mindmap' })
const openOutline = () => actions.run('workspace.open-with', {
  path: 'Trip.md', owner: 'files', id: 'mindmap.markdown'
})
```

## Global prompts from nested iframes

Merge these fields into `plugin.json`. Import `GlobalPrompt` from `@studio/ui`, mount it after a user action, and unmount it in `onConfirm`, `onCancel` and `onError`. The layout shows the host-verified plugin ID.

```json
{
  "consumes": ["layout.show-prompt"],
  "permissions": ["layout.prompts.run"]
}
```

For the SDK API, call `useExtensionActions()` from `@studio/sdk` at component scope and run `actions.run("layout.show-prompt", options)` on click. The result includes `confirmed`, `value` and `choice`. Cancellation returns confirmed false. Missing permission rejects the request. Confirmation grants no write access. Each plugin can have one pending prompt with a default timeout of 60 seconds. Never send passwords, tokens or protected originals. Inspect the contract with `studio docs action layout.show-prompt --json`.

## Resource creation and conversion

Declare match and create with schema, uiSchema and template on resource.types. Use project.types for structural checks. Call workspace.preview-create before workspace.create-resource. Read nodes and revisions with files.get-mindmap and supply expectedRevision for writes. Declare each service in consumes and request read and write. Use owner:id as type or resolve by dir and path. Pass values as a JSON object string. Declare both the router and the converter service. For legacy maps call files.upgrade-mindmap only after confirmation, passing confirm and the revision. Reread on conflicts without overwriting.

`extensions` in `workspace.list-resource-types` includes viewer extensions. Check `createExtensions` before creating. Files can display `.mdx` but its Markdown creator registers `.md` only. Use `workspace.resolve-resource` for an existing path. Match `useSlotMappings` rows by `slot`, `ctx.item.dir` and `type`. `exampleConsumes` lists additional services for an example and grants no permissions.

Open New file via `workspace.create-file`, `workspace.create-project` or `workspace.request-create`. Declare forms in `resource.types` for the host to render with `@studio/ui` `DialogForm` and `SchemaForm`. No extra menu is needed. Only file templates support custom extensions. For both preview and creation pass `type`, `dir: false`, `useFileName: true` (`workspace.preview-create`, `workspace.create-resource`).

- `workspace.list-resource-types`, `workspace.get-resource-type`, `workspace.resolve-resource`, `workspace.list-creators`, `workspace.get-create-schema`, `workspace.request-create`
- `resource.converters` → `workspace.list-converters`, `workspace.import-resource`, `workspace.export-resource`, `workspace.convert-resource`
- `files.validate-mindmap`, `files.list-topics`, `files.get-topic`, `files.get-topic-path`, `files.search-topics`
- `files.create-topic`, `files.update-topic`, `files.move-topic`, `files.duplicate-topic`, `files.reorder-topics`, `files.delete-topic`, `files.batch-topics`
- `files.active-mindmap`, `files.selected-topic`, `files.mindmap-changed`, `files.topic-selection-changed`, `files.mindmap-view-changed`


```json
{"slot":"resource.types","id":"note","title":"Note","match":{"dir":false,"extensions":[".note"]},"create":{"schema":{"type":"object","required":["title"],"properties":{"title":{"type":"string","maxLength":100}}},"uiSchema":{"title":{"defaultFrom":"name"}},"template":{"$text":"# {title}"}}}
```

Omit values when creating text, Markdown or interactive documents. New mind maps start with one topic. Add children with revision checks.

```ts
const services = useExtensionServices()
async function create() {
  const input = { type: 'files:mindmap', path: 'Trip.mindmap', values: JSON.stringify({ title: 'Trip' }) }
  const plan = await services.call('workspace.preview-create', input)
  return services.call('workspace.create-resource', input)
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
studio docs service workspace.get-create-schema --json
studio docs service files.batch-topics --json
studio docs action workspace.request-create --json
studio docs ui SchemaForm --json
```

### Third-party plugins and resource forms

Parse the result of workspace.get-create-schema with JSON.parse and render SchemaForm from @studio/ui. Serialize form data into values. Read defaults with useSlotMappings. Only users can change them in Settings. Specify type or use dir and path for the default creator.

```json
{
  "permissions": [
    "read",
    "write"
  ],
  "consumes": [
    "workspace.get-create-schema",
    "workspace.preview-create",
    "workspace.create-resource",
    "workspace.list-converters",
    "workspace.export-resource",
    "files.export-resource",
    "workspace.import-resource",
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
    JSON.parse(await services.call('workspace.get-create-schema', { type })), [])
  const create = async () => {
    const input = { type, path: 'Trip.mindmap', values: JSON.stringify(value) }
    await services.call('workspace.preview-create', input)
    await services.call('workspace.create-resource', input)
  }
  return data && <><SchemaForm {...data} name="Trip" value={value} onChange={setValue} />
    <Button onClick={create}>Create</Button></>
}
```

### Conversion permissions and topic revisions

Declare both the Workspace router and the converter service in consumes. Find service via workspace.list-converters. Set converter to choose a provider. Pass the latest revision as expectedRevision. On VERSION_CONFLICT reread and review changes. Ask before calling files.upgrade-mindmap on older maps.

```ts
const services = useExtensionServices()
const exportMap = () => services.call('workspace.export-resource', {
  path: 'Trip.mindmap', target: 'Trip.opml', converter: 'files:mindmap.export'
})
const importMap = () => services.call('workspace.import-resource', {
  path: 'Trip.opml', target: 'Copy.mindmap', converter: 'files:mindmap.import'
})
```

- `files.list-converters`, `files.convert-resource`, `files.import-resource`, `files.export-resource`
- `files.focus-topic`, `files.edit-topic`, `files.expand-topic`, `files.collapse-topic`
- `files.set-mindmap-layout`, `files.set-mindmap-connection`, `files.fit-mindmap`, `files.center-mindmap`, `files.undo-mindmap`, `files.redo-mindmap`


## Custom forms in nested views

Use your own `layout.overlay` contribution for conditional fields, validation and multi-step editing. Set `surface: "overlay"` and `render: true` in the manifest. Declare an action in `provides` with `kind: "action"`, `runtime: "view"`, `visibility: "private"`, matching `id` and `command`, and object schemas for `input` and `output`.

Call `useOverlayLauncher` in the nested view. In the overlay, use `useOverlayForm` with the same qualified ID. Render `Modal` and `DialogActions` from `@studio/ui` while a request is present. Keep the draft on validation failure. Call `request.submit(result)` on success or `request.cancel()` on cancel or close. Cancellation resolves to `null`. Pass `request.signal` to asynchronous work.

**Saving custom forms**

- **Plugin settings**. Declare `profile` in `exposes.settings` as a `readwrite` string with an empty default. Use `const prefs = usePluginSettings('probe')` and `await prefs.snapshot('profile')` to load the value and revision. Pass the original revision to the overlay and save all fields together with `await prefs.set('profile', JSON.stringify(value), revision)`. These public settings are scoped to the workspace. Other plugins need matching `consumesSettings` declarations. Store only small, non-sensitive values.
- **Workspace files**. The example declares services `list`, `read`, `save` and permissions `read`, `write`. Use `workspaceFiles(useStudio())`. Create with `files.write(path, text)`. To update, pass the revision from the initial `files.read(path)` as the third argument. Read back the filtered file and check the revision and fields. Do not treat a failed read as an empty file.

Reload on each open. Disable repeat submissions while saving and call `request.submit(result)` only after success. Keep the draft and show errors on read-only, denied or conflicting writes. A timeout cannot undo a committed write.

Private actions need no `consumes` or `layout.prompts.run` in the same plugin. Other plugins cannot call them even with a consumption declaration. The default timeout is 60 seconds. Pass `{ timeout: 300000 }` for longer forms. Handle `VIEW_BUSY`, `VIEW_UNAVAILABLE`, `TIMEOUT` and `ABORTED`. Submission returns data. Writes still require authorization and revision checks. Never pass credentials or protected originals.

## Multilingual documents

Use English keys with `useTranslation()` from `@studio/sdk`. Register translations through `ui.languages` and keep placeholders unchanged. Store `todo`, `in-progress` and `done` in project and board data. Translate them only when rendering. The framework supplies locale, file access and service dispatch. The Interactive Documents plugin owns MDX selection, its preference and the resolved save path.

The Interactive Documents plugin uses index.mdx as the English default. Add index-zh.mdx or index-zh-CN.mdx beside it. Settings → Plugins → Documents → Project settings → Follow interface language defaults to on. Try the full locale, language, then base. Turning it off selects the base. A valid plugin entry overrides studio.json entry. For docs/home.mdx use docs/home-en.mdx. Only MDX is matched. Supply translations yourself. Edit the displayed file and respect explicitly opened paths. Versions share canvas, board and assets and travel together in exports. Never write the match back to the manifest.

`followDocumentLanguage` = `true` · `documentEntry` · `portable.entryExtensions` = `[".mdx"]`

```json
{
  "permissions": ["read", "project.info.read"],
  "consumes": ["interactive-document.list-document-languages", "interactive-document.resolve-document-entry"]
}
```

```ts
const api = useExtensionServices()
const project = 'Demo.ai'
const variants = await api.call('interactive-document.list-document-languages', { project })
const { base, entry, language, matchedLanguage, following } =
  await api.call('interactive-document.resolve-document-entry', { project })
```

Turn off language matching to use the base entry. The canvas waits for pending edits to save before switching. Open the original and translations side by side from project files or links. Each window reads and saves its own path under the usual permissions, even if the automatic entry fails. Use a Program node without src for the automatic entry. Keep the base file even when translations exist. Avoid both index-zh-CN.mdx and index-zh_CN.mdx. Ambiguous language variants are skipped.

list-document-languages returns project-relative variants even when following is off. resolve-document-entry reports the preferred entry. An empty matchedLanguage indicates the base. Both services return metadata only. Save to the path and revision bound when editing began, even if the preference changes.

## Shortcuts

Declare plugin-prefixed IDs, title, keys and scope in contributes.keybindings. Mount global handlers in layout.overlay with useKeybinding. Use view for focused commands. Use useShortcutLabel, useCommandPalette and the QuickList and ShortcutBadge controls from @studio/ui. Check nested frames, conflicts, deactivation and permission denial.

`studio docs keybindings --json`

Use `primary` or `keys` and optional `secondary` (for example `Leader J`) with one handler. Check both project mappings and the current leader before suggesting keys.

Plugin authorization · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

On macOS run `studio app install` only on request. Choose a writable default on first launch or if missing. `studio` adds a terminal workspace. Switch manually from the sidebar. Use `--no-open` for tests.

Use `studio app start --window -w .` for WebKit or `--browser` for a browser. The local URL from `studio app status` opens an independent page.

The Files ONLYOFFICE conversion endpoint is internal. Third-party views must not call it or forward protected previews.

The Files plugin loads SheetJS from its bundled worker and renders DOCX in a sandbox. Keep workbook content and model targets out of shared snapshots.

## Global updates

Run `studio update --check` or `studio update --dry-run` from the npm global installation to preview the latest release. Run `studio update` to install it, sync global official plugins and skills, and refresh an existing macOS launcher in its current mode. Save your work and restart running servers and windows.

Use `studio update --all --dry-run` to include global npm plugins, skills and toolkits. Review permissions and toolkit changes before running `studio update --all --yes`. Local builds are skipped. Toolkit members follow their manifest. The program, installed launcher and selected global extensions update in one transaction. Studio stages changes before switching files. A failed check or missing approval cancels the update. A failure during the switch restores the previous files and installation records. If interrupted, run `studio update` again to recover before retrying. Keep the recovery files if restoration fails. Local environments still need their own sync.

Concurrent writers and recovery attempts are refused while the owner or a registered worker is active. After an interruption, run `studio update` using the same global installation. A recovery run only restores an uncommitted update or finishes cleanup for a committed one. If a file has changed or a backup cannot be verified, preserve `~/.studio/.updating/` and the npm staging directory. Resolve the conflict and retry. Do not delete the lock or the backups.

### Plugin security checks

Use `studio doctor --security` to inspect installed plugins without starting them. Add `--global` for the global environment or `--json` for machine-readable output. Plain `studio doctor` also includes the report. Check `active` alongside `services`. Services describe what declared host permissions allow, including for disabled plugins.

- `blocked` indicates unverifiable files, invalid entry points, conflicting package identity or inconsistent grants. Check the installation and trusted backup. Even `--yes` cannot override these checks.
- `review` identifies sensitive access, added grants or potential view replacements. Check the publisher and purpose before confirming. `notice` flags pending trust or unavailable history.
- `clear` means these checks found no issue. Local checks cannot prove safety or detect every change to both files and installation records.

Preview with `studio plugin install PACKAGE --dry-run` or `studio plugin update ID --dry-run`. Compare the proposed grants before using `--yes`. Toolkit and batch updates use the same checks. After an update, the report compares grants with the recorded transaction snapshot when available.

Unchanged updates preserve the previous rollback snapshot. Batch updates skip toolkit members. Preview a toolkit update with `studio toolkit update ID --dry-run` to see removals. A batch with failures exits with a nonzero status. Rollback verifies saved files and grants without creating local trust. Check `studio doctor --security` after restoring a copied project.

Use the registered privacy services with explicit grants for encrypted settings. The private server handler for built-in plugins is not an installed plugin API.
