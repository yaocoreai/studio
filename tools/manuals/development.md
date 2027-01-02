---
name: studio-development
description: Develop, debug and package Studio plugins, register slot contributions and verify permissions.
---

# Plugin development

For custom file extensions or directory suffixes, read `studio extension skill studio/custom-formats.md` for complete parsers, editors, saves and revision conflict handling.

Desktop Studio includes Node.js, React, React DOM, TypeScript, esbuild and SDK declarations. No system Node.js check is needed there. The npm edition installs build tools only on request. Check `studio extension toolchain --dry-run --json`. If the status is `missing`, run `studio extension toolchain` once from a trusted directory. This downloads pinned tools from your configured npm registry into a shared user cache without modifying the project. Existing project dependencies take precedence. Install extra libraries locally.

For the npm edition, check `node --version` and `npm --version` before starting Studio. For an on-demand standalone build, check them before preparing missing tools. If either command is missing or Node.js is older than 24, we recommend installing Node.js 24 or later with npm from <https://nodejs.org/>. Reopen the terminal and repeat both checks. If detection still fails, check PATH.

In distribution.json, set `"toolchain": "bundled"` (default) for offline development or `"toolchain": "on-demand"` for a smaller runtime. Both include the SDK. The status is `bundled` for built-in tools and `ready` for a prepared cache. When building a bundled distribution from the npm edition, prepare the tools first.

## From a request to a working tab

1. From the intended folder run `studio status --json` and `studio extension list --sources --json`. Check existing project files too. Reuse the source, never the installed bundle. Keep the workbench running with `studio .` if needed. If status is unverified, do not start a duplicate server. A restricted terminal may be unable to probe loopback. Use the desktop browser if available and confirm the project before relying on a candidate URL. File-based development and local deployment can proceed independently.
2. For a standalone tab run `studio extension create brief --tab --json` once. Edit index.ts in the returned directory. Navigation and content are wired up without an install. Add only needed grants in package.json. For a daily report use read permission with read and watch services, sdk.request('read', {path:'daily.md'}, signal), and sdk.watchFiles with disposal. For React components use `studio extension create brief --project --json`, adapt the directory viewer to a tab and review build dependencies.
3. From the original folder run `studio extension deploy ./brief --dry-run --json`. Resolve missingBuildModules first. With approval set to directory run `studio extension deploy ./brief --json` directly, without --yes or another prompt. With review, check the source and grants. The user can opt into Trust local plugin builds once in the workbench guide preview. Never enable trust on their behalf or use --yes to bypass review. If a build fails, check the previous view, repair the source and redeploy. Restore by redeploying the last working source when needed.
4. Reload the project URL, open the tab and compare figures with independent totals. Exercise filters, a duplicate, a malformed record and file changes in a disposable fixture. Check a narrow viewport and reload. Report what passed and anything unverified. Never change real records for a test.

<!-- philosophy -->

## Choose a scope

Use `stu .` for the current directory and `stu client start` for the selected personal client. Inspect clients with `stu client list`. Select one with `stu client use ID`. The official Launcher tracks its own folders. Use `stu launcher list` for saved folders and `stu status --all --json` for running sessions. Run project scripts with `stu run NAME`. Run `stu .` first. Use `stu proxy list` in the same directory. Start project services separately with `npm run dev`. Preview uses project dependencies and never installs them.

For project packages, edit studio.plugins in package.json and inspect `stu list --json`. Check existing development sources with `studio extension list --sources --json` and reuse the returned path when available. For sources managed in the user directory, use `stu extension create ID --local --json` and edit the returned source path. The CLI stores deployment state in the user directory. Declare native clients only in user packages. Review native code before granting trust. Use `stu client revoke ID` for a client and `stu trust revoke .` for a folder.

## Directory projects and sources

Run `studio .` in any directory. Opening a folder needs no configuration. For a command, use `studio run dev` to run an existing package script. Put optional declarations in the `studio` field of package.json. Keep development tools independent from Studio.

Project CLI commands use the current directory. Run them beside the intended package.json. Studio never searches a parent directory for a missing script or plugin. Reopening a compatible running session reuses its loaded plugins. Restart it to apply source changes.

```json
{
  "name": "example",
  "scripts": {"dev": "node tools/server.mjs"},
  "studio": {
    "plugins": ["./tools/outline"]
  }
}
```


Use `studio update ID` to update one source or `studio update --plugins` for all declared sources. Keep standalone web assets in a dedicated public folder.

Use `studio install` to restore declared sources. Use `studio link ./tools/outline` for local development or `studio install -g SOURCE` for a personal install. Supported sources include npm names, GitHub repositories with optional revisions and local paths. Check the source and its build dependencies first. Use `studio trust .` only for directories whose current and future native code may run with your OS permissions. Revoke with `studio trust revoke .`. Restart the host after changing plugin sources. Remote descriptors never grant execution rights.

A plugin has a package name, version and a single `studio` object with `type` set to `plugin`, an `id` and `apiVersion` 1. Place slots, permissions, services and entry points in that object. For custom commands declare `cli.executable`, `cli.commands` with id and args, and optionally `cli.passthrough`. Run `studio list --json` and `studio info ID --json`. An externally started service remains under its owner's control.

## Resource addresses and providers

Use OS paths for ordinary files. A `studio://file/` URI always denotes a local path. A logical address such as `studio://resource/Users/demo/server.ftp!/repo.ghrepo!/docs/guide.md` enters providers only at explicit `!/` boundaries. Encode a literal bang as %21. Run `studio resolve URI --json` or `studio resolve ../guide.md --base URI --json`. Preserve the original URI for writes and pass the revision. Missing providers must fail closed.

Trusted project providers declare `mount` with extension, config filename, descriptor version, required keys and an entry module. The module exports async `mount({config, sourceUri})` returning an identity, list and read methods, and optionally write. Return direct children with name and dir. Return text and revision for reads. Check the supplied revision atomically on writes. Use source-relative references, including from virtual documents. Keep local-only tools explicit. Never copy credentials into addresses, descriptors or logs.

A data-only plugin can publish `contracts` with a separate `contractNamespace`. A provider implements a version via its provides row. Use `requires` for mandatory plugins and `consumes` for optional services. Resource definitions use kind `resource`. Declare `resourceCapabilities` on project.types or resource.types. Privacy uses privacy.resource and separate encryption, authorization, transport, secrets and dialog groups. Use `studio contract list` to inspect bindings. Losing a provider must never expose protected data.

Settings groups plugins that declare only `contracts` under Plugin contracts. Appearance → Appearance extensions groups packs that contribute to just one slot (`ui.languages`, `ui.themes`, `ui.icons`, `ui.fonts`). Multiple entries in one slot count as one pack. Keep settings, executable code and other capabilities in the manifest when needed. Mixed plugins and plugins with settings stay in the sidebar. Skill guides and resource files may accompany a pack. No naming convention or visibility flag is required. Search and `layout.open-settings` with `pluginId` open installed packs even when disabled.

Every plugin in the default preset must set `studio.description` in `package.json`. Third-party plugins may omit it. Write one short English sentence about what users can do. Use that exact sentence as the message key in every bundled language, including English. Settings uses the translation for tooltips, search and plugin details. Keep setup instructions in the guide and maintain the AI skill summary separately.

Build and development logs default to English. Start with `npm run dev` or `studio .` and open `.git` in Explorer. The bundled extension opens directly in a writable folder. Revoke or restore access in **Settings → Git**.

`npm run dev` prints the local URL without opening a browser. Press Ctrl+C to stop the server. Closing a browser tab leaves the terminal session running. If npm exits unexpectedly, the launcher stops its build and server children. Source changes use filesystem notifications with a 30-second reconciliation scan. When notifications are unavailable the launcher falls back to polling.

`@studio/sdk` · `@studio/sdk/server` · `parseResourceRange(uri)` · `formatResourceRange(uri, range)` · `readTextRange(text, range)` · `replaceTextRange(text, range, replacement)`

Pass a separate `useTreeSelection(scope, drop)` controller to each `FileTree.selection`. The SDK helpers `dragFiles` and `droppedFiles` exchange paths and source scope only. Revalidate at the destination. Declare consumed actions. `explorer.request-file-operation` accepts paths, operation (copy, move, delete) and optional target. It requires read and write and succeeds only after confirmation and completion. `explorer.add-favorites` requires explorer.favorites.write and read. Both accept 1–32 paths.

`@studio/sdk` → `resourceAddress`, `fileSelection`, `aiInstructions`. `@studio/ui` → `ResourceStatus`, `ResourceProperties`, `resourceCopyActions`, `menuGroups`. Explorer → `file.menu`, `folder.menu`, `project.menu`, `resource.menu`, `resource.properties`. Files → `file.status`.

Use Button, IconButton and Input from `@studio/ui`. Use `MoreMenu` in context mode for right-click menus, `ActionTooltip` for hints, `InlineMessage` with kind alert or status for inline feedback, and `Disclosure` for collapsible sections. Menu actions can use `pickFiles` to receive selected files. Pass only prepared blobs or data URLs to `downloadFile` after permission and export checks.

Use `@studio/ui` for overlays. Choose `Modal`, `DialogForm` or `ConfirmDialog` for dialogs. Pass title, open and onOpenChange to `Sheet`, with optional side left or right. Use `Shadcn.Drawer` for drawers, `PopoverPanel` for anchored panels and `StatusOverlay` for non-interactive hints. Send notifications through `useStudio().notice` to the layout’s `NoticeHost`.

For `settings.content`, use `PreferenceGroup` from `@studio/ui` to group options, `PreferenceRow` for labeled controls and `PreferenceSwitch` for toggles. The optional `description` stays with its label. Match the input ID to `htmlFor`.

Only plugins declaring `proactiveSkill: true` alongside `skill` appear in AI skills. Read guides and subguides in each active extension’s settings. Use a single-line description in the YAML front matter of SKILL.md, up to 200 characters without controls, backticks or angle brackets. Guides without an eligible summary remain readable. Layouts with manage access use `connectDiscovery` with action inspect for the catalog and managed block, dismiss for local refusal, preview with id and enabled, then apply with the same fields, token and confirmed set to true. The server rechecks the file version and proposed content. Fetch guide bodies on demand with `skillText`. Bundled guides follow the extension. Run `studio extension skill studio/skill.md` for authoring instructions.

Keep personal instructions outside the markers. Adding or updating extensions does not increase the length of this block.


explorer.canvas and explorer.difference each host one view beneath the tabs. Neither passes file content. Query tabs and files with your own permissions.

Use `item.fragment` for a heading and `item.navigationId` to detect repeat visits. Keep both transient.

Set `linkFiles: true` on a `project.types` contribution to handle links to files on its canvas. Explorer resolves the project from the file service and sends `item.linkedFile` with a fresh `item.navigationId`. Use the linked file’s fragment for the heading. Keep navigation data out of saved tabs and project files. Missing, blocked and guarded targets do not open.

<!-- include plugin-development | Overlays across views -->

<!-- include plugin-development | Transient notifications -->

## UI design patterns

Use `@studio/ui` and theme tokens. In Appearance enable Show components, then open Components → Design patterns. Search for the local examples below. Inspect actual props with `studio docs ui PreferenceRow --json`.

- `SettingsExample`. In `settings.content` group related controls with `PreferenceGroup`. Put scope in `description` and reserve `footer` for notes. Use `PreferenceSwitch` for toggles. In `PreferenceRow` place the label and description together and the control on the right. Use `compact` for dense lists. Let the kit handle spacing and wrapping.
- `ResultsExample`. Use `LoadingState` while waiting, `ErrorState` with a recovery action on failure, and `EmptyState` only after a successful empty result. Use `compact` inside `Disclosure`. Choose `ViewState` for panel messages and `InlineMessage` for field feedback. Cancel pending work on unmount.
- Use `TagInput` for comma-separated names. Bind `value` and `onChange` to a string draft, including unfinished input. Enter, commas and multiline paste create tags. Validate the whole draft before saving.
- `ActionsExample`. Use `Button` with `primary` for the main action, `outline` for a standalone test or reset, and `ghost` for contextual toolbar actions. Label `IconButton`. Confirm destructive changes with `ConfirmDialog`. Never rely on hover or color alone. Use `<Button variant="outline" wrap>` for long translated labels in narrow rows.

Localize visible text. Check keyboard navigation, focus return, narrow widths, both themes, read-only mode and missing providers.

## Advanced components

Open Components and select a card title for its MDX detail page. Advanced components includes `AppTable` (alias `DataTable`), `AppForm` (`Form`) and `AppDataView` (`DataView`) from `@studio/ui`. The examples use local records. Extensions supply their own permissions, requests, persistence and validation. Supply stable getRowId values. Control filters with filterForm.query or pass navigation.search and navigation.replace for query synchronization. Trusted registration builds compile imported MDX using the extension’s declared @mdx-js/mdx dependency. Never import user documents as component code.

AppForm uses one column below 40rem of available form width and two from 40rem. Explicit layout.columns and columnSpan follow the form container at 40, 48, 64, 80 and 96rem (sm through 2xl). A numeric column count stays fixed. Standard controls are 32px high with 14px text and 28px high with 13px text in compact mode.

## Implementation and distribution

1. Identify the slot provider, contribution ID, input context, permission checks and behavior when dependencies are missing. Check the current `docs/runtime.mx/en.mdx`, public SDK and provider manifest. Use a unique plugin ID and leave the official preset intact.
2. Copy the [command plugin template](templates/command/package.json) directory into a new folder. Replace the package name, ID, title and command. The template responds only to an explicit command.
3. Register views in `contributes.slots`. Use `dashboard.widgets` for home cards and `settings.content` for settings. To replace a public view, match its slot and contribution ID, set `render` to true and request permissions separately. React views use `@studio/ui` and `@studio/sdk/react`. Declare `entry` and `viewBundle`, and keep contribution order consistent with the manifest. Start a project plugin with `studio extension create <id>`. Run `studio extension build <dir>`. Use project.types, project.templates, resource.views and projectFiles.
4. Use host file services and filters. Deny access when checks fail. Do not read another plugin’s DOM, import internal sources or access the disk directly. Release subscriptions, views, timers and background tasks on deactivation.
5. Run `npm pack --dry-run` in the package folder to check entry points, then run `npm pack`. In a temporary HOME and test explorer, run `studio extension install ./package.tgz --local` and `studio doctor`. Test before and after authorization, missing optional dependencies, repeated activation, recovery after uninstall and narrow-screen scrolling. Check versions, package contents and permission changes. Publish only on explicit request.


Call `projectFiles(studio, item.path).list('', signal, { metadata: true })` for optional regular file fields `size` (bytes), `modified` and `created` (Unix milliseconds) in one listing. This requires the `read` permission and `list` service without exposing the workbench root. The default listing omits these fields, as do directories, protected entries and links. Creation time may be unavailable. Use file revisions for writes.

## Discover contracts on demand

Check `studio docs interfaces <id> --json` for availability, offered slots and contributions. Ask for one signature with `studio docs sdk projectFiles --json` or `studio docs ui Button --json`. Find examples under Settings → General → Help.

Declare exposes.slots and render Slot. Request host operations in services. Publish a host command and input/output schemas in provides. Declare consumes before calling useExtensionServices().call. Limit exposes.settings to public scalars. Request owner.key:read and :write separately in consumesSettings. Read before writing with usePluginSettings, unsubscribe on teardown, and test disabled, unauthorized, conflicting and read-only cases. Compare actual calls with Developer interfaces in Settings.

Use `pluginStorage(useStudio(), area)` for per-plugin configuration, cache and data. The host resolves the location and identity. Never store credentials or revealed content.

`config | cache | data` · `services: ["pluginStorage"]` · `studio docs sdk pluginStorage --json`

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

### CX · Board tasks

CX shows open tasks on the dashboard. Select the canvas name to open the canvas, the title to locate a card, or the status to move it. Completed tasks leave the list.

Only a task’s `column` records its status. Read `canvas.get-board` with `project.tasks.read`. Writes require `project.tasks.write` and the current index.json revision. Refresh on board changes and verify deletion with `get-task`.

`todo` · `in-progress` · `done`

```tsx
useExtensionEvent('canvas.board-changed', refreshTasks, onError, { project })
const actions = useExtensionActions()
const requestDelete = () => actions.run('canvas.delete-task', {
  path: project, id, expectedRevision: board.revision,
})
```

## Discover only the capabilities you need

Inspect a single contract with studio docs service canvas.list-tasks --json. Use action, event or context for the other kinds. Declare qualified IDs in consumes and request minimum permissions. Request UI through useExtensionActions. Read initial data and refetch on useExtensionEvent invalidation. Send expectedRevision and reconcile conflicts. Run studio docs types --output studio.generated.d.ts in a clean plugin project. Check denied access, read-only mode, disable and reload.

<!-- include runtime | Mind map viewer API -->

## Global prompts from nested iframes

Merge these fields into `package.json`. Import `GlobalPrompt` from `@studio/ui`, mount it after a user action, and unmount it in `onConfirm`, `onCancel` and `onError`. The layout shows the host-verified plugin ID.

```json
{
  "studio": { "consumes": ["layout.show-prompt"] }
}
```

The example targets the default layout. For a replacement, declare its action ID or a versioned action contract in `studio.consumes`. Pass that target to `GlobalPrompt.action` or `ViewerSwitcher.settingsAction`. The provider mounts `PromptHost` with its qualified command name.

For the SDK API, call `useExtensionActions()` from `@studio/sdk/react` at component scope and run `actions.run("layout.show-prompt", options)` on click. The result includes `confirmed`, `value` and `choice`. Cancellation returns confirmed false. The host rejects calls without the declared dependency. Confirmation grants no write access. Each plugin can have one pending prompt with a default timeout of 60 seconds. Never send passwords, tokens or protected originals. Inspect the contract with `studio docs action layout.show-prompt --json`.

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

Omit values when creating text, Markdown or canvas projects. New mind maps start with one topic. Add children with revision checks.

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

Private actions need no `consumes` in the same plugin. Other plugins cannot call them even with a consumption declaration. The default timeout is 60 seconds. Pass `{ timeout: 300000 }` for longer forms. Handle `VIEW_BUSY`, `VIEW_UNAVAILABLE`, `TIMEOUT` and `ABORTED`. Submission returns data. Writes still require authorization and revision checks. Never pass credentials or protected originals.

## Multilingual documents

For a language pack, keep the version at the root of `package.json`. Declare `ui.languages` in `studio.contributes.slots` and put the dictionary in that entry’s `messages` field. Any provider may contribute to `en` or `zh-CN`.

Use English keys with `useTranslation()` from `@studio/sdk/react`. Register translations through `ui.languages` and keep placeholders unchanged. Store `todo`, `in-progress` and `done` in board data. Translate them only when rendering. The framework supplies locale, file access and service dispatch. MX chooses the language version. The file viewer edits the resolved source path.

CX directories open on the infinite canvas with a task board. The first visit fits the nodes. Later visits restore the saved position and zoom. Never nest a CX directory inside another CX, even through intermediate folders. Keep one shared layout. Place an MX directory on the canvas as a File node with `props.src` set to `./Manual.mx`.

In `Manual.mx/`, save one ordinary file per language, such as `en.md` and `zh-CN.mdx`. Edit these files directly with relative links. No manifest or asset folder is required. MX uses the local selection, then the interface locale, a compatible language and script, or the first readable language file by name. Only directories use the CX and MX project types.

<!-- include plugin-development | Interface translation coverage -->

## Shortcuts

Declare plugin-prefixed IDs, title, keys and scope in contributes.keybindings. Mount global handlers in layout.overlay with useKeybinding. Use view for focused commands. Use useShortcutLabel, useCommandPalette and the QuickList and ShortcutBadge controls from @studio/ui. Check nested frames, conflicts, deactivation and permission denial.

`studio docs keybindings --json`

Use `primary` or `keys` and optional `secondary` (for example `Leader J`) with one handler. Check both project mappings and the current leader before suggesting keys.

Plugin authorization · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

On macOS, Windows and Linux run `studio launcher install` only on request. Bare `stu` prints help. `stu .` opens the folder in a browser without changing desktop history. `stu client start` runs the selected client. Launcher requires a folder on first use. Choose last, fixed or always ask in settings. Missing folders reopen the picker. Removing a listing preserves files.

Use `studio launcher start --window -w .` for WebKit or `--browser` for a browser. The local URL from `studio launcher status` opens an independent page.

The Files ONLYOFFICE conversion endpoint is internal. Third-party views must not call it or forward protected previews.

The Files plugin loads SheetJS from its bundled worker and renders DOCX in a sandbox. Keep workbook content and model targets out of shared snapshots.

<!-- include runtime | Install and update plugins from GitHub -->

## Global updates

Run `studio update --dry-run` from the npm global installation to preview the latest release. Run `studio update` to install it and refresh an existing macOS launcher in its current mode. Save your work and restart running servers and windows.

Use `studio update --all --dry-run` to include global npm and GitHub extensions and toolkits. Review permissions and toolkit changes before running `studio update --all --yes`. Local builds are skipped. Toolkit members follow their manifest. The program, installed launcher and selected global extensions update in one transaction. Studio stages changes before switching files. A failed check or missing approval cancels the update. A failure during the switch restores the previous files and installation records. If interrupted, run `studio update` again to recover before retrying. Keep the recovery files if restoration fails. Project extensions are updated separately.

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

Run `studio extension create vendor --standalone` to generate a single package.json with a studio field. Add `--ui` for a root layout, public declarations and development dependencies. Static packages support `studio extension build vendor`, `studio extension verify vendor` and `studio extension pack vendor` without installing dependencies. List relative source directories in the extensions array of distribution.json. Run `studio distribution dev distribution.json` in a temporary sandbox. From the source tree, `npm run build:core` generates a standalone kit with studio-core/README.md. Verify signed releases using an independent trusted public key. Signed releases open without a directory by default. Use `-w DIR` to open a explorer, `--readonly` to limit writes and `--uri studio://vendor/add` to target a view with acceptsUri. Product state is scoped to the signer and product ID.

Use `studio extension resolve TARGET --json` for discovery. Set skill to skill/SKILL.md and list linked guides in resources. With the extension enabled, read `studio extension skill vendor` or `studio extension skill vendor/theme.md` on demand. Keep guide bodies out of project instructions.

Use `studio file read studio://file/absolute/path` in a running instance. For write, pipe text to stdin and supply the current local file version with `--revision`. Core owns studio://file and enforces scope and filtering even with no extensions. Isolated services declare protocol, resourceOperation, input, output and expose in provides. Invoke exposed services through `studio extension call vendor query --stdin` or `studio mcp`. MCP offers studio.discover, studio.skill and studio.call.

Declare `tree: true` on a project.types contribution with a list operation to host a project branch. Views with the resource service and read grant call `useResources().list({project: path})` for the first level and use node URIs for descendants. A view declaring acceptsUri can call `useResources().initialUri()` for its launch address.

For host.mjs, export async execute(request, ctx). Use ctx.services.call for one level of declared downstream isolated services. Idle workers retire after five seconds. ctx.keepAlive(reason) returns a release function. Dev reloads source changes. Restart after manifest changes.

<!-- include distribution | External links and release updates -->

<!-- include security | Installation approval and host access -->

<!-- include distribution | Signed product services -->

<!-- include runtime | Local folders and shortcuts -->

## View grants and embedded pages

The verified product assigns rights to compiled views in `defaults.viewGrants`, for example
`{"shell":["commands.send"],"reader":["commands.receive","protection.viewer"]}`.
A custom distribution must be signed. A view manifest, a matching ID, a preview or a replacement cannot grant itself rights.
Active views can receive shortcut hints and activity signals, follow resource links and request browser clipboard writes by default. Shared state, unrestricted cross-frame commands and trusted activity reporting still require distribution grants.
Each of `protection.filter` and `protection.viewer` has at most one owner. They select the protected view and the read-only Blob recipient. Neither authorizes decryption by AI or installs server code.
A product server module can return `endpoint`, a positive byte limit `requestLimit` and `handle(files, body, upload, call)` from `activate`. Only its active view can use that private endpoint through `requestProvider`.

Choose CX for the infinite canvas and task board. Group and connect materials on the canvas and track work on the board. Use Markdown directly for a single document that only needs reading.

Use CX for the canvas and tasks. MDX may import a project component directly, for example `import Panel from "../src/Panel.jsx"`. Keep the underlying tool independently runnable. Release listeners and connections on unmount. Trusted projects can mount existing services with Web Preview and Proxy, so components can request data without embedding another application.

Compiled views can embed HTTP(S) pages. The page keeps its own origin and receives no Studio session. Its own framing policy still applies. Only open trusted documents, as they can initiate network requests.

### Independent distribution builds

Use the same `studio distribution build distribution.json --sign-key /path/to/private.pem` for any vendor. The default build emits its composition at `dist/distribution.json` with precompiled views (`studio.compiled`, `studio.chunks`) and staged services (`serverRoot`). Use source directories for a custom composition. Only sign reviewed inputs. Server entries run with process privileges.

Run npm ci per extension with its lockfile on the target platform. The builder copies installed dependencies and available optional dependencies into each server's private node_modules, including nested versions. Use devDependencies for build tools and dependencies for runtime compilers. List extra server assets in studio.serverFiles as relative file paths. Missing required packages or linked inputs fail the build. Project imports such as three resolve from the document project. Core ships neither the MDX compiler nor Three.js.

### Building a product from source extensions

Each extension is a standalone npm project with its own lockfile. Set package.json studio.type to plugin and declare its ID in studio.id. Use the same source builder for every publisher. The optional studio.registration flag derives slots from the default export of the view entry, enables split chunks and translation of known UI literals, and expands capabilities.mjs during a trusted build. If local copies are absent, Studio uses TypeScript and esbuild from the bundled or prepared toolchain. To generate scoped utilities set studio.styles to a relative folder such as src and install tailwindcss and @tailwindcss/cli 4 as development dependencies.

Use @studio/sdk/server for publisher server modules. Start a signed product with its verified runtime CLI. The -w target may be a file or directory. Use --uri with a studio:// address for external requests. A single file sets the base directory to its parent. Select a running instance with -p PORT for extension list, info, resolve and skill. A product member can be disabled, enabled or uninstalled by the same instance using -p PORT. Signed members keep their original bytes and record removal in the publisher profile. Re-enable to restore them. Use --safe-mode with --public-key on the packaged runtime to check its verifier and add restore for terminal recovery.

Bare `stu` prints help. `stu .` opens the folder in a browser without changing desktop history. `stu client start` runs the selected client. Launcher requires a folder on first use. Choose last, fixed or always ask in settings. Missing folders reopen the picker. Removing a listing preserves files.

Client history is separate from terminal sessions. Reuse requires a compatible service for the same client. A one-use ticket carries no privacy grant.

The macOS launcher uses the installed window or browser mode for files, folders and confirmed links. `studio launcher start --window -w PATH` accepts a file or folder. External `studio://` links require confirmation and open read-only without project settings. After building, maintainers can run `npm run test:mac` in a logged-in macOS GUI session with Chrome, Xcode command line tools and Accessibility permission. LaunchServices targets temporary apps without changing default associations.

Development and npm installations use compiled extension artifacts. Use `npm test` for quick source checks without a build. Run an affected file directly with `node --test tests/integration/skills.test.mjs`, for example. Use `npm run verify` for type checks, a build, integration tests and browser tests. Launch tests run separately. After a build, `npm run test:startup` checks cold and cached development launches, the installed npm command and a signed product with isolated test data.

<!-- commands -->

<!-- include security | Project privacy -->

## Plugin contracts

Declare versioned contracts under `studio.contracts` in package.json. IDs use the plugin ID as the default namespace. A contract package can declare `studio.contractNamespace` explicitly. The publisher may be a data-only plugin. Run `studio docs contracts --json` to discover schemas. A provider adds a public provides entry with implements, matching version, kind, effect, permissions, input and output. A consumer declares the contract object in consumes and requests the required permissions separately. Use a string only to target a specific service.

```json
{
  "contracts": [{
    "id": "wordkit.clean", "version": 1, "selection": "single",
    "kind": "service", "effect": "pure", "permissions": [],
    "input": {"type":"string"}, "output": {"type":"string"}
  }]
}
```

```json
{
  "provides": [{
    "id": "clean", "command": "clean", "implements": "wordkit.clean", "version": 1,
    "kind": "service", "effect": "pure", "permissions": [],
    "input": {"type":"string"}, "output": {"type":"string"}
  }]
}
```

Declare `"consumes":[{"contract":"wordkit.clean","version":1}]`. In a view call `useExtensionServices().callContract("wordkit.clean", 1, text)`. In a host call `ctx.services.call({contract:"wordkit.clean",version:1}, text)`. For a mounted action use `useExtensionActions().run({contract:"privacy.open-redaction",version:1}, {path})` with read and privacy.dialogs.run.

- single requires one matching provider or a binding. In Settings → Plugin contracts choose a provider or reset to Default. Distribution defaults.contracts maps an ID or group to a provider. A publisher can set defaultProvider to its own ID. A missing selected provider stops the call.
- multiple returns an array of records containing provider and value in ascending provider ID order. pipeline passes each result to the next provider in that order and requires identical input and output schemas. Both modes accept only pure services without requested permissions. Errors stop execution.
- group binds all member operations together for the same version. A provider must implement every member. Actions require single. A project contract uses kind resource and an object schema. A project.types contribution supplies resourceCapabilities keyed by contract ID, with version and options. Only validated options appear in item.resourceCapabilities.
- Privacy publishes privacy.resource and a linked privacy.encryption group. Changing a binding does not transfer existing keys or grants. Restore the original provider to read its SDK records. Protected filters and private endpoints require a trusted build or an approved host provider.

Run `node packages/cli/index.mjs distribution verify examples/contracts/distribution.json --json` in the Studio repository to verify the independent example.

<!-- include runtime | Plugins and resources -->

<!-- include plugin-development | Native client plugins -->

<!-- include runtime | Appearance providers -->

## Preview project modules

Run `stu .` first. Use `stu proxy list` in the same directory. Start project services separately with `npm run dev`. Preview uses project dependencies and never installs them.

Use `stu preview open index.html` for an executable preview. Keep the static viewer for untrusted HTML. Use relative imports in MDX and module scripts in HTML. Install matching React and React DOM (18+) in the project. Standalone notes use the bundled document runtime. For custom builds use the external development server.

```json
{"studio":{"config":{"web-preview":{"service":"demo"},"proxy":{"routes":{"demo":{"target":"http://127.0.0.1:5173","mounts":["/api/"]}}}}}}
```

Approve only trusted project code. All pages sharing this origin can access its mounted services. Temporary routes use `stu proxy add demo http://127.0.0.1:5173` and `stu proxy remove demo`. Removing a route leaves the upstream running.

### Developing and testing providers

Use approved workers for ordinary services and user-approved host packages or reviewed builds for in-process modules. Use `RouteContext` from `@studio/sdk/server`. In `host.bind(ctx)`, call `ctx.origin(id)` then `mount(path, handler)`. A trailing slash matches a directory and the longest prefix wins. Handlers receive the request, response and optional upgrade bytes. Call `dispose()` on the origin and clear timers in `host.close()`. Register CLI verbs with `server.namespace`, `server.cli` and `host.manage(action, args)`.

Declare consumption of `web.transform` v1 before calling `ctx.contract('web.transform')`. The pure pipeline preserves `path` and `source` and may add `code` and `css`. Pass unrelated extensions through unchanged. Inspect active implementations with `stu contract providers service.resolve` and `stu contract providers web.preview`. Raw HTTP streams use the trusted server hook `service.forward`.

Use `studio.config` for project settings. Targets must use unprivileged loopback ports. Set `paths` on a standalone proxy for additional upstreams with directory prefixes stripped. For discovery, point `descriptor` at a secret-free project-relative `*.endpoint.json` containing port, instance and an optional websocket port. The proxy checks instance through `probe` before forwarding. Use `socket` for the path to that WebSocket port. Limit preview access with `mounts`. Omitting it allows all paths. Authorize only trusted projects.

Use ctx.provide(name, binding, version) for trusted transport hooks. Bind web.publish and web.enabled to web.preview, and service.forward to service.resolve. A missing selected owner never falls back. JS, MJS and TS entries can export mount(root). Custom file types can use web.transform and export the same function for stu preview open.

<!-- include plugin-development | SDK entry points and npm server workers -->

<!-- include plugin-development | User-selected host providers -->

<!-- include plugin-development | Authentication providers -->

## ResourceView · CX / MX

A CX folder needs only index.json. Use File nodes for optional content. MX selects a readable language file and delegates it to the active viewer. The language selector shares the file toolbar. Switching back to automatic selection clears the local override. Relative links and writes use the actual Markdown or MDX path. Neither plugin requires the other.

For an independent folder viewer, register project.types and resource.views. Declare viewerCapabilities.embed only for safe embedding. Pass the real listed child and the parent Item to ResourceView as item and container. Pass presentation with resource, title, instanceId, mode and selector (label, value, options) plus onSelectOption. A viewer declaring inlineToolbar displays the selector and calls returnViewResult after resolving any unsaved changes. Otherwise provide a local selector. Never bypass read-only, guarded or blocked flags. See tests/fixtures/variant-view.

Set `search.projects` to true to include direct child projects with their own declarative search rules. Plain folders remain outside this delegation. For one-level privacy delegation, the parent declares `includeOptedInChildren` and the child declares `allowInParent` under `privacy.resource` options. Both flags must be true for this route. The child's rules alone govern its files.

A custom preview slot can pass `forwardResourceLinks` and the actual child `item` within a ResourceLink provider. The child calls `useResourceLink()` from a user gesture. The host derives the source path from its own item, checks frame origin and access, and rejects blocked, guarded or filtered sources. Resource views forward links automatically. Declare `viewerCapabilities.embed` as false to require a separate view for a file or folder. To replace Markdown rendering alone, contribute to `file.preview` with a matching file extension.

For source editing, register a resource viewer with role `editor` and `viewerCapabilities.edit`. An eligible preferred editor takes priority. Use `returnViewResult('return-to-preview')` after saving to exit the embedded editor. Set `viewerCapabilities.text` for text comparison through filtered reads. This flag grants no file access.

<!-- include runtime | Resource services in a Server Worker -->
