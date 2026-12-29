---
name: studio-development
description: Develop, debug and package Studio plugins, register slot contributions and verify permissions.
---

# Plugin development

For a project plugin, review the dry run and run `studio extension deploy ID --yes --json`. For preview only, use `studio extension dev ID --yes --json`. Use the plugin ID from the same installation as the open writable folder. Trusted ordinary local builds run automatically. Only request review if the workbench prompts. Wait for the command to finish. Never request passwords or codes in chat. A Mac app window works without a terminal. One preview lasts until replacement, deployment of that ID or shutdown. Open its URL and select its port with `-p PORT`. Use `studio open PATH --verify --json` for one resource at a time. Compare verification.viewer with `studio extension resolve PATH --json`. Test interactions separately.

Run `studio extension list --sources --json` to find existing project plugins before creating one. The commands `studio extension create inspector`, `studio extension dev inspector` and `studio extension deploy inspector` default to the project. Use `--global` for personal plugins or `--standalone` with create and dev for independent packages. Edit the generated skill/SKILL.md. Review source and dependencies before installing them in the returned source directory. Share source and the package lock with teammates. Use `npm ci` in a reviewed checkout. Preview or deploy with `--dry-run` first. Interactive approval trusts the build. Automation requires explicit `--yes` after review. The open folder picks up deployed changes. Check `studio extension info inspector --local --json` and `studio extension skill inspector`.

Build and development logs default to English. Start with `npm run dev` or `studio .` and open `.git` in Explorer. The bundled extension opens directly in a writable folder. Revoke or restore access in **Settings → Git**.

An open folder follows local installs, updates and removals without restarting, including creation or removal of `.studio/extensions.lock.json`. Window settings and storage stay in their original location. The app loads installed packages only. In `npm run dev`, adding a source under `.studio/plugins/` prompts for trust. Removing its directory ends the preview. Save pending edits to let the view refresh.

`npm run dev` prints the local URL without opening a browser. Press Ctrl+C to stop the server. Closing a browser tab leaves the terminal session running. If npm exits unexpectedly, the launcher stops its build and server children. Source changes use filesystem notifications with a 30-second reconciliation scan. When notifications are unavailable the launcher falls back to polling.

`@studio/sdk` · `@studio/sdk/server` · `parseResourceRange(uri)` · `formatResourceRange(uri, range)` · `readTextRange(text, range)` · `replaceTextRange(text, range, replacement)`

Pass a separate `useTreeSelection(scope, drop)` controller to each `FileTree.selection`. The SDK helpers `dragFiles` and `droppedFiles` exchange paths and source scope only. Revalidate at the destination. Declare consumed actions. `explorer.request-file-operation` accepts paths, operation (copy, move, delete) and optional target. It requires explorer.dialogs.run, read and write and succeeds only after confirmation and completion. `explorer.add-favorites` requires explorer.favorites.write and read. Both accept 1–32 paths.

`@studio/sdk` → `resourceAddress`, `fileSelection`, `aiInstructions`. `@studio/ui` → `ResourceStatus`, `ResourceProperties`, `resourceCopyActions`, `menuGroups`. Explorer → `file.menu`, `folder.menu`, `project.menu`, `resource.menu`, `resource.properties`. Files → `file.status`.

Use Button, IconButton and Input from `@studio/ui`. Use `MoreMenu` in context mode for right-click menus, `ActionTooltip` for hints, `InlineMessage` with kind alert or status for inline feedback, and `Disclosure` for collapsible sections. Menu actions can use `pickFiles` to receive selected files. Pass only prepared blobs or data URLs to `downloadFile` after permission and export checks.

Use `@studio/ui` for overlays. Choose `Modal`, `DialogForm` or `ConfirmDialog` for dialogs. Pass title, open and onOpenChange to `Sheet`, with optional side left or right. Use `Shadcn.Drawer` for drawers, `PopoverPanel` for anchored panels and `StatusOverlay` for non-interactive hints. Send notifications through `useStudio().notice` to the layout’s `NoticeHost`.

For `settings.content`, use `PreferenceGroup` from `@studio/ui` to group options, `PreferenceRow` for labeled controls and `PreferenceSwitch` for toggles. The optional `description` stays with its label. Match the input ID to `htmlFor`.

Use a single-line description in the YAML front matter of SKILL.md, up to 200 characters without controls, backticks or angle brackets. Guides without an eligible summary remain readable. Layouts with manage access use `connectDiscovery` with action inspect for the catalog and managed block, dismiss for local refusal, preview with id and enabled, then apply with the same fields, token and confirmed set to true. The server rechecks the file version and proposed content. Fetch guide bodies on demand with `skillText`. Bundled guides follow the extension. Run `studio extension skill studio/skill.md` for authoring instructions.

Keep personal instructions outside the markers. Adding or updating extensions does not increase the length of this block.


explorer.canvas and explorer.difference each host one view beneath the tabs. Neither passes file content. Query tabs and files with your own permissions.

Use `item.fragment` for a heading and `item.navigationId` to detect repeat visits. Keep both transient. The link relay requires resource.links.

## Advanced components

Open Components and select a card title for its MDX detail page. Advanced components includes `AppTable` (alias `DataTable`), `AppForm` (`Form`) and `AppDataView` (`DataView`) from `@studio/ui`. The examples use local records. Extensions supply their own permissions, requests, persistence and validation. Supply stable getRowId values. Control filters with filterForm.query or pass navigation.search and navigation.replace for query synchronization. Trusted registration builds compile imported MDX using the extension’s declared @mdx-js/mdx dependency. Never import user documents as component code.

AppForm uses one column below 40rem of available form width and two from 40rem. Explicit layout.columns and columnSpan follow the form container at 40, 48, 64, 80 and 96rem (sm through 2xl). A numeric column count stays fixed. Standard controls are 32px high with 14px text and 28px high with 13px text in compact mode.

## Choose the development and delivery scope

- Studio resolves the user home directory to its real path before locating `~/.studio`. The environment directory itself must be a real directory.
- Use `--global` for personal plugins in `~/.studio/plugins/<id>/` and `--local` for project plugins in `./.studio/plugins/<id>/` at the current directory. Respect the requested scope even when an ID exists in another environment.
- Run this example at the current directory. For a personal plugin replace every `--local` with `--global` and use `~/.studio/plugins/outline` as the npm prefix. For existing sources skip creation and pass an explicit directory such as `./outline` to dev and deploy.
- Review the source, dependencies, permissions, services and target. A dry run checks manifests, required plugins and entry paths without building. Keep source separate from installed files. Use `--yes` only for trusted builds. Preview uses actual explorer permissions, so test with synthetic files. Do not deploy when only development or preview was requested.

Run `studio extension store list` to see package sizes in bytes, installation and rollback references, and reclaimable space. Preview with `studio extension store prune --dry-run`, then run `studio extension store prune` to remove unused packages. All three commands support `--json`. Cleanup is manual. Disabled installations and available rollback snapshots retain packages, including after uninstall.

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

Verify saves, conflicts, recovery after a broken build, unsaved edits and narrow layouts. Review and reauthorize changed permissions or services. Redeploy to update and use `studio extension rollback outline --local --dry-run` to inspect rollback. Local delivery needs no publication. Use packaging and installation below only for distribution.

## Implementation and distribution

1. Identify the slot provider, contribution ID, input context, permission checks and behavior when dependencies are missing. Check the current `docs/runtime.ax/index.mdx`, public SDK and provider manifest. Use a unique plugin ID and leave the official preset intact.
2. Copy the [command plugin template](templates/command/plugin.json) directory into a new folder. Replace the package name, ID, title and command. The template responds only to an explicit command. Set `studio.manifest` in `package.json` to `plugin.json` and keep both versions in sync. Declare only the permissions and services you need.
3. Register views in `contributes.slots`. Use `dashboard.widgets` for home cards and `settings.content` for settings. To replace a public view, match its slot and contribution ID, set `render` to true and request permissions separately. React views use `@studio/ui` and `@studio/sdk`. Declare `entry` and `viewBundle`, and keep contribution order consistent with the manifest. Start a project plugin with `studio extension create <id>`. Install its development dependencies and run `studio extension build <dir>`. Use project.types, project.templates, resource.views and projectFiles.
4. Use host file services and filters. Deny access when checks fail. Do not read another plugin’s DOM, import internal sources or access the disk directly. Release subscriptions, views, timers and background tasks on deactivation.
5. Run `npm pack --dry-run` in the package folder to check entry points, then run `npm pack`. In a temporary HOME and test explorer, run `studio extension install ./package.tgz --local` and `studio doctor`. Test before and after authorization, missing optional dependencies, repeated activation, recovery after uninstall and narrow-screen scrolling. Check versions, package contents and permission changes. Publish only on explicit request.


Call `projectFiles(studio, item.path).list('', signal, { metadata: true })` for optional regular file fields `size` (bytes), `modified` and `created` (Unix milliseconds) in one listing. This requires the `read` permission and `list` service without exposing the workbench root. The default listing omits these fields, as do directories, protected entries and links. Creation time may be unavailable. Use file revisions for writes.

## Discover contracts on demand

Check `studio docs interfaces <id> --json` for availability, offered slots and contributions. Ask for one signature with `studio docs sdk projectFiles --json` or `studio docs ui Button --json`. Find examples under Settings → General → Help.

Declare exposes.slots and render Slot. Request host operations in services. Publish a host command and input/output schemas in provides. Declare consumes before calling useExtensionServices().call. Limit exposes.settings to public scalars. Request owner.key:read and :write separately in consumesSettings. Read before writing with usePluginSettings, unsubscribe on teardown, and test disabled, unauthorized, conflicting and read-only cases. Compare actual calls with Developer interfaces in Settings.

Use `pluginStorage(useStudio(), area)` for per-plugin configuration, cache and data. The host resolves the location and identity. Never store credentials or revealed content.

`config | cache | data` · `services: ["pluginStorage"]` · `permissions: ["plugin.storage.read", "plugin.storage.write"]` · `studio docs sdk pluginStorage --json`

## Exclusive slots and viewers

A resolved `project.types` contribution defaults to `presentation: "package"`. Explorer shows one resource and Quick Open includes the project. Search skips its contents. Use `"folder"` for expandable projects with searchable children. Both retain `dir: true`. Open as folder changes only the current tab. Unrecognized directories remain browsable subject to file service permissions.

Explorer contributes a basic text editor and folder browser to `resource.views`. Limit `condition` to `item.dir` for a general viewer. Use `match.dir` and `match.extensions` for specific suffixes. A temporary choice takes precedence over a suffix preference, automatic suffix match, general preference and automatic general match, in that order. Role and order apply within each scope. Space uses `fallback`. Set All files and All folders independently under Settings → General → Type mappings.

Inspect the contracts below. In `exposes.slots`, the provider declares `mode: "single"`, `selectable: true` and `mapping.keys` (`["item.dir", "item.ext"]` for resources). Mount with `Slot`, enumerate with `registry.get` and resolve with `registry.resolve`. Multiple tools may coexist. File filters still run in sequence.

Add the following entry to `contributes.slots` and supply its view in the same entry order. Pick a distinct ID to avoid replacing an official view. After access and matching checks, precedence is temporary choice, user default, primary, editor, then fallback. Use order within each tier. The alternative role requires explicit selection or a user default. openWith can limit menu choices.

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
studio docs slots explorer --json
studio docs interfaces files --json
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

### .ax project and task status

Store project status only in `index.json` as `project.status`. Creation, settings and cards use this value. Each task has its own `column` in the fixed three-column board. Moving a task leaves project status unchanged.

`todo` · `in-progress` · `done`

A fixed column ID takes precedence over its label and completion flag. If a stored project status is unrecognized, cards and SDK reads show the default without changing the file. Choose a valid status in Project settings before saving.

The `document.get-board` service requires both `project.tasks.read` and `project.info.read`. Its status belongs to the project and its revision covers board writes only. Use the revision from get-project-status for project status changes.

For tasks alone use `list-tasks` or `get-board-summary` with `project.tasks.read`. Task mutations also require `project.tasks.write`. Status changes require `project.info.read` and `project.info.write`. Read initial values and subscribe separately to project and board changes. Read again on notification. Request deletion in the open board. A true result means the request was accepted. Cancellation keeps the task. Verify deletion with `get-task`.

```tsx
useExtensionEvent('document.status-changed', refreshStatus, onError, { project })
useExtensionEvent('document.board-changed', refreshTasks, onError, { project })
const actions = useExtensionActions()
const requestDelete = () => actions.run('document.delete-task', {
  path: project, id, expectedRevision: board.revision,
})
```

## Discover only the capabilities you need

Inspect a single contract with studio docs service document.list-tasks --json. Use action, event or context for the other kinds. Declare qualified IDs in consumes and request minimum permissions. Request UI through useExtensionActions. Read initial data and refetch on useExtensionEvent invalidation. Send expectedRevision and reconcile conflicts. Run studio docs types --output studio.generated.d.ts in a clean plugin project. Check denied access, read-only mode, disable and reload.

## Mind map viewer API

Files provides three viewers. Use mindmap for project folders, mindmap.exchange for XMind, FreeMind and OPML, and optionally mindmap.markdown for Markdown. Set dir to true to query folder declarations. Check the actual project type and permissions before opening.

Declare only calls you use in `consumes`. `files.list-formats`, `files.list-viewers`, `files.detect-format` and the `files.viewers-changed` event target files by default. Pass `{ "dir": true }` for folders. Extensions only identify candidates. With `explorer.projects.read`, use `explorer.list-projects` to confirm `projectType` is `files:mindmap` with entry `map.json`. A same-suffix file or empty folder is not a project. `files.get-capabilities` grants no permissions. Call `explorer.open-with` only on a user gesture with `explorer.tabs.run` and `read`. Convert external formats to a copy before editing. Never use `mindmap` as a plugin ID or write mappings directly.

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

Declare match and create with schema, uiSchema and template on resource.types. Use project.types for structural checks. Call explorer.preview-create before explorer.create-resource. Read nodes and revisions with files.get-mindmap and supply expectedRevision for writes. Declare each service in consumes and request read and write. Use owner:id as type or resolve by dir and path. Pass values as a JSON object string. Declare both the router and the converter service. For legacy maps call files.upgrade-mindmap only after confirmation, passing confirm and the revision. Reread on conflicts without overwriting.

`extensions` in `explorer.list-resource-types` includes viewer extensions. Check `createExtensions` before creating. Files can display `.mdx` but its Markdown creator registers `.md` only. Use `explorer.resolve-resource` for an existing path. Match `useSlotMappings` rows by `slot`, `ctx.item.dir` and `type`. `exampleConsumes` lists additional services for an example and grants no permissions.

Open New file via `explorer.create-file`, `explorer.create-project` or `explorer.request-create`. Declare forms in `resource.types` for the host to render with `@studio/ui` `DialogForm` and `SchemaForm`. No extra menu is needed. Only file templates support custom extensions. For both preview and creation pass `type`, `dir: false`, `useFileName: true` (`explorer.preview-create`, `explorer.create-resource`).

- `explorer.list-resource-types`, `explorer.get-resource-type`, `explorer.resolve-resource`, `explorer.list-creators`, `explorer.get-create-schema`, `explorer.request-create`
- `resource.converters` → `explorer.list-converters`, `explorer.import-resource`, `explorer.export-resource`, `explorer.convert-resource`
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

### Third-party plugins and resource forms

Parse the result of explorer.get-create-schema with JSON.parse and render SchemaForm from @studio/ui. Serialize form data into values. Read defaults with useSlotMappings. Only users can change them in Settings. Specify type or use dir and path for the default creator.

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

### Conversion permissions and topic revisions

Declare both the Explorer router and the converter service in consumes. Find service via explorer.list-converters. Set converter to choose a provider. Pass the latest revision as expectedRevision. On VERSION_CONFLICT reread and review changes. Ask before calling files.upgrade-mindmap on older maps.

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


## Custom forms in nested views

Use your own `layout.overlay` contribution for conditional fields, validation and multi-step editing. Set `surface: "overlay"` and `render: true` in the manifest. Declare an action in `provides` with `kind: "action"`, `runtime: "view"`, `visibility: "private"`, matching `id` and `command`, and object schemas for `input` and `output`.

Call `useOverlayLauncher` in the nested view. In the overlay, use `useOverlayForm` with the same qualified ID. Render `Modal` and `DialogActions` from `@studio/ui` while a request is present. Keep the draft on validation failure. Call `request.submit(result)` on success or `request.cancel()` on cancel or close. Cancellation resolves to `null`. Pass `request.signal` to asynchronous work.

**Saving custom forms**

- **Plugin settings**. Declare `profile` in `exposes.settings` as a `readwrite` string with an empty default. Use `const prefs = usePluginSettings('probe')` and `await prefs.snapshot('profile')` to load the value and revision. Pass the original revision to the overlay and save all fields together with `await prefs.set('profile', JSON.stringify(value), revision)`. These public settings are scoped to the explorer. Other plugins need matching `consumesSettings` declarations. Store only small, non-sensitive values.
- **Explorer files**. The example declares services `list`, `read`, `save` and permissions `read`, `write`. Use `fileSystem(useStudio())`. Create with `files.write(path, text)`. To update, pass the revision from the initial `files.read(path)` as the third argument. Read back the filtered file and check the revision and fields. Do not treat a failed read as an empty file.

Reload on each open. Disable repeat submissions while saving and call `request.submit(result)` only after success. Keep the draft and show errors on read-only, denied or conflicting writes. A timeout cannot undo a committed write.

Private actions need no `consumes` or `layout.prompts.run` in the same plugin. Other plugins cannot call them even with a consumption declaration. The default timeout is 60 seconds. Pass `{ timeout: 300000 }` for longer forms. Handle `VIEW_BUSY`, `VIEW_UNAVAILABLE`, `TIMEOUT` and `ABORTED`. Submission returns data. Writes still require authorization and revision checks. Never pass credentials or protected originals.

## Multilingual documents

Use English keys with `useTranslation()` from `@studio/sdk`. Register translations through `ui.languages` and keep placeholders unchanged. Store `todo`, `in-progress` and `done` in project and board data. Translate them only when rendering. The framework supplies locale, file access and service dispatch. The Interactive Documents plugin owns MDX selection, its preference and the resolved save path.

The Interactive Documents plugin uses index.mdx as the English default. Add index-zh.mdx or index-zh-CN.mdx beside it. Settings → Extensions → Documents → Project settings → Follow interface language defaults to on. Try the full locale, language, then base. Turning it off selects the base. A valid plugin entry overrides index.json project.entry. For docs/home.mdx use docs/home-en.mdx. Only MDX is matched. Supply translations yourself. Edit the displayed file and respect explicitly opened paths. Versions share canvas, board and assets and travel together in exports. Never write the match back to the manifest.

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

Turn off language matching to use the base entry. The canvas waits for pending edits to save before switching. Open the original and translations side by side from project files or links. Each window reads and saves its own path under the usual permissions, even if the automatic entry fails. Use a Program node without src for the automatic entry. Keep the base file even when translations exist. Avoid both index-zh-CN.mdx and index-zh_CN.mdx. Ambiguous language variants are skipped.

list-document-languages returns project-relative variants even when following is off. resolve-document-entry reports the preferred entry. An empty matchedLanguage indicates the base. Both services return metadata only. Save to the path and revision bound when editing began, even if the preference changes.

## Shortcuts

Declare plugin-prefixed IDs, title, keys and scope in contributes.keybindings. Mount global handlers in layout.overlay with useKeybinding. Use view for focused commands. Use useShortcutLabel, useCommandPalette and the QuickList and ShortcutBadge controls from @studio/ui. Check nested frames, conflicts, deactivation and permission denial.

`studio docs keybindings --json`

Use `primary` or `keys` and optional `secondary` (for example `Leader J`) with one handler. Check both project mappings and the current leader before suggesting keys.

Plugin authorization · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

On macOS run `studio app install` only on request. Launch without a folder or use `studio .` for the current directory.

Use `studio app start --window -w .` for WebKit or `--browser` for a browser. The local URL from `studio app status` opens an independent page.

The Files ONLYOFFICE conversion endpoint is internal. Third-party views must not call it or forward protected previews.

The Files plugin loads SheetJS from its bundled worker and renders DOCX in a sandbox. Keep workbook content and model targets out of shared snapshots.

## Global updates

Run `studio update --dry-run` from the npm global installation to preview the latest release. Run `studio update` to install it and refresh an existing macOS launcher in its current mode. Save your work and restart running servers and windows.

Use `studio update --all --dry-run` to include global npm extensions and toolkits. Review permissions and toolkit changes before running `studio update --all --yes`. Local builds are skipped. Toolkit members follow their manifest. The program, installed launcher and selected global extensions update in one transaction. Studio stages changes before switching files. A failed check or missing approval cancels the update. A failure during the switch restores the previous files and installation records. If interrupted, run `studio update` again to recover before retrying. Keep the recovery files if restoration fails. Project extensions are updated separately.

Concurrent writers and recovery attempts are refused while the owner or a registered worker is active. After an interruption, run `studio update` using the same global installation. A recovery run only restores an uncommitted update or finishes cleanup for a committed one. If a file has changed or a backup cannot be verified, preserve `~/.studio/.updating/` and the npm staging directory. Resolve the conflict and retry. Do not delete the lock or the backups.

### Plugin security checks

Use `studio doctor --security` to inspect installed plugins without starting them. Add `--global` for the global environment or `--json` for machine-readable output. Plain `studio doctor` also includes the report. Check `active` alongside `services`. Services describe what declared host permissions allow, including for disabled plugins.

- `blocked` indicates unverifiable files, invalid entry points, conflicting package identity or inconsistent grants. Check the installation and trusted backup. Even `--yes` cannot override these checks.
- `review` identifies sensitive access, added grants or potential view replacements. Check the publisher and purpose before confirming. `notice` flags pending trust or unavailable history.
- `clear` means these checks found no issue. Local checks cannot prove safety or detect every change to both files and installation records.

Preview with `studio extension install PACKAGE --dry-run` or `studio extension update ID --dry-run`. Compare the proposed grants before using `--yes`. Toolkit and batch updates use the same checks. After an update, the report compares grants with the recorded transaction snapshot when available.

Unchanged updates preserve the previous rollback snapshot. Batch updates skip toolkit members. Preview a toolkit update with `studio extension update ID --dry-run` to see removals. A batch with failures exits with a nonzero status. Rollback verifies saved files and grants without creating local trust. Check `studio doctor --security` after restoring a copied project.

Use the registered privacy services with explicit grants for encrypted settings. The private server handler for built-in plugins is not an installed plugin API.

## Independent extensions and distributions

Run `studio extension create vendor --standalone` for the two manifests. Add `--ui` for a root layout, public declarations and development dependencies. Static packages support `studio extension build vendor`, `studio extension verify vendor` and `studio extension pack vendor` without installing dependencies. Install dependencies inside the extension before building a view. List relative source directories in the extensions array of distribution.json. Run `studio distribution dev distribution.json` in a temporary sandbox. From the source tree, `npm run build:core` generates a standalone kit with studio-core/README.md. Verify signed releases using an independent trusted public key. Signed releases open without a directory by default. Use `-w DIR` to open a explorer, `--readonly` to limit writes and `--uri studio://vendor/add` to target a view with acceptsUri. Product state is scoped to the signer and product ID.

Use `studio extension resolve TARGET --json` for discovery. Set skill to skill/SKILL.md and list linked guides in resources. With the extension enabled, read `studio extension skill vendor` or `studio extension skill vendor/theme.md` on demand. Keep guide bodies out of project instructions.

Use `studio file read studio://file/absolute/path` in a running instance. For write, pipe text to stdin and supply the current local file version with `--revision`. Core owns studio://file and enforces scope and filtering even with no extensions. Isolated services declare protocol, resourceOperation, input, output and expose in provides. Invoke exposed services through `studio extension call vendor query --stdin` or `studio mcp`. MCP offers studio.discover, studio.skill and studio.call.

Declare `tree: true` on a project.types contribution with a list operation to host a project branch. Views with the resource service and read grant call `useResources().list({project: path})` for the first level and use node URIs for descendants. A view declaring acceptsUri can call `useResources().initialUri()` for its launch address.

For host.mjs, export async execute(request, ctx). Use ctx.services.call for one level of declared downstream isolated services. Idle workers retire after five seconds. ctx.keepAlive(reason) returns a release function. Dev reloads source changes. Restart after manifest changes.

## External links and release updates

On macOS, `studio app install` declares the `studio://` scheme. When macOS sends a link to the app, it asks for confirmation and opens it read-only in the global environment. External links do not select a project environment. Keep credentials out of links.

Use an independent trusted key with `studio distribution install release --output my-app --public-key public.pem`. Specify a stable product ID in the release. Repeat with the same destination to update. Run `studio distribution run my-app --public-key public.pem` or switch back with `studio distribution rollback my-app --public-key public.pem`. The switch applies on next launch. User data stays in place and previous revisions remain on disk.

Extensions can list their exposed ordinary slots in `viewDefaults.page` and `viewDefaults.resource`. Entries accept only `slot` and optional boolean `render`. Defaults apply to declarative views without explicit render contributions.

## Installation approval and host access

The eight default extensions support disable, uninstall and re-enable. Dependency checks apply. Settings keeps the active layout. Removing the last layout requires explicit headless confirmation in the CLI. Mandatory file checks remain active when the protection view is disabled.

Review the source, permissions, digest and environment in the workbench for connected single-package installs. Use the local terminal for offline installation, updates and restoration. Enter the master password to authorize the displayed plan. The verifier requests a code only if configured. CLI commands display readable English output by default, including dry runs. Add `--json` for one JSON result on stdout. Interactive approval and background progress use stderr. Guide bodies and file content retain their original language. MCP always uses JSON-RPC. Credential input is hidden. First use prompts for personal vault creation. The `--yes` flag cannot replace authentication. Use `studio --safe-mode` for global verifier diagnostics. With a working distribution and an existing local vault, use `studio --safe-mode restore` to authenticate and restore the disabled or removed global verifier.

Hosts run isolated by default. A host.mjs entry with `runtime` set to `native` and the `system.native.run` permission can access files, processes and network with the OS account’s privileges. Approve only trusted code. Native mode is unavailable in read-only sessions or on Windows. Built-in hosts use the build catalog digest. Signed product installations and signed optional hosts use verified artifacts. Installed packages reuse installation approval. Extra source previews and required native hosts in uninstalled independent releases retain terminal approval.

Set `replaces` to the original provider ID for an ordinary view with the same slot and contribution ID. Set a host service’s `visibility` to `private` to restrict it to the owner. Private services cannot be exposed to CLI, MCP or other extensions.

On macOS run `studio distribution app release --output Product.app --public-key public.pem` with an independent trusted public key to create a locally signed app including its runtime. Set `product.icon` to an icns file alongside the manifest. App packaging rejects required native extensions. A signed distribution can list optional native extension IDs in `defaults.optionalNative`. Verified optional hosts run directly in writable folders unless revoked. Public distribution requires platform signing and notarization.

## Signed product services

List extension IDs in distribution.json under `servers` to build their standalone server.mjs modules into the executable. Declare `runtime: "server"` for services. The public registry checks caller, grants, version and read-only mode. Modules may export execute, activate and verifyInstall. Optional `verifier` selects one of those modules. Installation candidates cannot approve themselves. Review privileged code before signing. Verify with an independent kit and trusted key, then launch with the product runtime. Ordinary installs and previews cannot load server modules. See Product server modules in the kit README.

## Local folders and shortcuts

An externalOpen receiver handles approved UI open requests. Select one with defaults.fileOpener when several exist. Extensions can host projects and custom URIs. The file protocol is reserved by Core.

Core manages shortcut registration, scope, both columns, conflicts and dispatch. Contribute keybindings and register handlers with `useKeybinding`. Build settings with `editMapping` and `shortcutConflicts`. Shared edits require `keybindings.settings.write`. A cross-extension global launcher needs the receiver's explicit `publicLauncher` declaration.

## View grants and embedded pages

The verified product assigns rights to compiled views in `defaults.viewGrants`, for example
`{"shell":["commands.send"],"reader":["commands.receive","protection.viewer"]}`.
A custom distribution must be signed. A view manifest, a matching ID, a preview or a replacement cannot grant itself rights.
Use `state.read` and `state.write` for shared state, `commands.send` and `commands.receive` for cross-frame commands, `shortcuts.hints` for shortcut hints, `activity.send` and `activity.receive` for user activity signals, `resource.links` for navigation and `clipboard.write` for clipboard writes.
Each of `protection.filter` and `protection.viewer` has at most one owner. They select the protected view and the read-only Blob recipient. Neither authorizes decryption by AI or installs server code.
A product server module can return `endpoint`, a positive byte limit `requestLimit` and `handle(files, body, upload, call)` from `activate`. Only its active view can use that private endpoint through `requestProvider`.

Compiled views choose which HTTP(S) pages to embed. In an interactive document use `<iframe src="http://127.0.0.1:5173/" title="Game" />`. Start the development server separately. The page keeps its own origin and receives no Studio session. Its own framing policy still applies. Only open trusted documents, as they can initiate network requests.

### Independent distribution builds

Use the same `studio distribution build distribution.json --sign-key /path/to/private.pem` for any vendor. The default build emits its composition at `dist/distribution.json` with precompiled views (`studio.compiled`, `studio.chunks`) and staged services (`serverRoot`). Use source directories for a custom composition. Only sign reviewed inputs. Server entries run with process privileges.

Run npm ci per extension with its lockfile on the target platform. The builder copies installed dependencies and available optional dependencies into each server's private node_modules, including nested versions. Use devDependencies for build tools and dependencies for runtime compilers. List extra server assets in studio.serverFiles as relative file paths. Missing required packages or linked inputs fail the build. Project imports such as three resolve from the document project. Core ships neither the MDX compiler nor Three.js.

### Building a product from source extensions

Each extension is a standalone npm project with its own lockfile. Set package.json studio.type to plugin and studio.manifest to plugin.json. Use the same source builder for every publisher. The optional studio.registration flag derives slots from the default export of the view entry, enables split chunks and translation of known UI literals, and expands capabilities.mjs during a trusted build. Install TypeScript and esbuild locally. To generate scoped utilities set studio.styles to a relative folder such as src and install tailwindcss and @tailwindcss/cli 4 as development dependencies.

Use @studio/sdk/server for publisher server modules. Start a signed product with its verified runtime CLI. The -w target may be a file or directory. Use --uri with a studio:// address for external requests. A single file sets the base directory to its parent. Select a running instance with -p PORT for extension list, info, resolve and skill. A product member can be disabled, enabled or uninstalled by the same instance using -p PORT. Signed members keep their original bytes and record removal in the publisher profile. Re-enable to restore them. Use --safe-mode with --public-key on the packaged runtime to check its verifier and add restore for terminal recovery.

With no target, the macOS app and `studio app start` restore the last writable folder reached by an authenticated app session. Missing or invalid folders open an empty window. Explicit files, folders and URIs take precedence. Single files, read-only visits, ordinary browser tabs and terminal launches alone do not replace the saved path. Bare `studio` still opens an empty window. Use `studio .` for the current directory.

The npm CLI and signed app share local discovery and recent folders. Compatible instances can reuse the same path and access mode. Explicit ports, custom environments and development previews bypass automatic matching. Signed products retain separate runtime environments. A switch uses a one-time ticket and transfers no privacy grants. Unused app servers retire about 15 seconds after switching away or after 30 minutes of ordinary inactivity. Terminal servers remain under terminal control. Use `studio app status` to inspect paths, ports and origins.

The macOS launcher uses the installed window or browser mode for files, folders and confirmed links. `studio app start --window -w PATH` accepts a file or folder. External `studio://` links require confirmation and open read-only without project settings. After building, maintainers can run `npm run test:mac` in a logged-in macOS GUI session with Chrome, Xcode command line tools and Accessibility permission. LaunchServices targets temporary apps without changing default associations.

Development and npm installations use compiled extension artifacts. Run `npm run verify` for type checks, integration tests and browser tests. After a build, `npm run test:startup` checks cold and cached development launches, the installed npm command and a signed product with isolated test data.

## Command reference

```text
studio open
studio status
studio doctor
studio update
studio extension store | list | info | skill | resolve | call | run | install | update | enable | disable | uninstall | rollback | create | dev | build | verify | pack | deploy
studio file stat | list | read | write
studio docs sdk | ui | interfaces | slots | services | actions | events | contexts | commands | keybindings | settings | service | action | event | context | types
studio app install | start | status | uninstall
studio distribution dev | build | verify | run | install | rollback | app | command
studio mcp
```

Use `studio --help` for groups and `studio extension --help`, `studio docs --help` or `studio distribution --help` for details. Install a collection with `studio extension install collection.json`. Other operations recognize its ID. Individual extensions, collections and distributions have separate rollback records. Use `studio extension run ID COMMAND` for publisher-bound offline commands and `studio extension call ID SERVICE` for live services. Enable AI discovery after previewing the change in the UI.

Repeat `studio .` or `npm run dev` to reuse a compatible folder service. The second command prints its URL and exits. Development and regular launches stay separate. Use `studio status --all --json` to list instances and `-p PORT` to select one. Use `-w DIR` to choose the workspace. Read-only mode, explicit environments and port choices constrain reuse. A single-file launch stays independent.

For Codex, run `studio open "docs/report.md" --no-open --json`. Open `resources[0].url` in the built-in browser and check the rendered document. The top-level `url` points to the workspace. This starts a missing service without launching the system browser or changing existing tabs. A ready link confirms path validation only. Links are local to the running instance, expire on restart or eviction and recheck access when visited. Request a fresh link if necessary. Omit `--no-open` to open or focus a tab in the existing workbench.

Use `useViewLifecycle()` to suspend view work while hidden. `useQuery({ key, query, files, invalidateOn })` shares concurrent reads and reuses results in the same isolated view. Include all input parameters in the key and pass the supplied AbortSignal to the read. Cache only non-sensitive results. Use `useQueryClient().invalidate(prefix)` for manual refresh and `diagnostics()` for aggregate counters.

Declare an event in `provides` with `kind: "event"`, `runtime: "view"`, a command name, an object input schema and string output. The command is a declaration and needs no executable host. The owning view can call `useExtensionEvents().emit('demo.changed', { project })` after a successful write or `invalidateContext(id)` for a declared context. Declare the qualified ID in the consumer's `consumes` and request its permissions. The host checks both installations and the input, then sends an opaque change marker only to matching subscribers. Multiple changes can coalesce. Read the initial value separately with `useExtensionEvent`, or use `invalidateOn: [{ id: 'demo.changed', input: { project } }]` with a query. The event stream does not start a native host.
