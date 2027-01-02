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

## Framework design philosophy

Treat files and directories as resources. A project plugin adds meaning to a resource. Prefer portable formats such as Markdown, HTML and JSON that people and tools can use outside Studio. When an optional viewer is absent, preserve ordinary browsing wherever access rules allow. Never bypass a required filter or authorization check.

Choose where a change belongs in this order. Stop at the first option that meets the need.

1. Reuse the OS, browser, npm or existing project dependencies. Keep complex applications independently runnable and integrate them through a component, service or proxy when useful.
2. Extend the plugin that owns the data and its write rules. Dashboard arranges widgets. Canvas contributes open tasks and moves cards on its own board. Other plugins can contribute their own widgets.
3. Create a plugin when the capability has an independent lifecycle. Verify that disabling it removes its contributions without breaking unrelated resources.
4. Reuse a public contract for cross-plugin access. Introduce a contract only for a concrete interaction between independent providers and consumers. Document the data owner, permissions, failures and behavior when a provider disappears.
5. Change Core only for a general mechanism that public extension points cannot provide. Explain the missing capability and why it cannot live in a plugin. Keep format names, plugin IDs and business rules out of the mechanism.

Bundled plugins are defaults. Verify that an independent plugin can perform the same operation through the public SDK under equivalent grants, with the default provider disabled. Treat any gap as an architecture issue to investigate. Test denied access and cleanup as well as success.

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

## Overlays across views

A replacement layout mounts one `OverlayHost`, its `PromptHost`, the notification host and the declared overlay slot. In the default layout, declare `layout.open-settings` to open preferences. Pass `{fileRule: 'hiddenFiles'}` to focus a file rule. Unknown fields are rejected. The action does not change settings.

All callers of `GlobalPrompt`, including bundled plugins, declare the provider action in `studio.consumes` (default `layout.show-prompt`). The host supplies the caller identity. Command grants cannot replace this declaration. Only the provider opens an external HTTP(S) link after confirmation.

The framework connects registered views. Use local `Modal`, `Sheet`, `ConfirmDialog` and menus for interactions within a view. Use `GlobalPrompt` for workbench decisions. Pair `useOverlayLauncher` with `useOverlayForm` in a same-plugin `layout.overlay` view for complex forms. Give nested forms separate actions. Each form accepts one request at a time and rejects overlap with `VIEW_BUSY`. Closing a child preserves the parent draft.

Place the trigger and panel in separate views of the same plugin. Declare the panel in `layout.overlay` with `surface: "overlay"` and `render: true`. Pair them by a plugin-qualified name. No command grants are required. The framework maps coordinates across frames including scrolling, borders and positive axis-aligned scaling. Removing the anchor or moving it outside the viewport closes the panel.

```tsx
import { useWorkbenchPopover } from '@studio/sdk/react'
import { Button, WorkbenchPopover } from '@studio/ui'

function Trigger() {
  const open = useWorkbenchPopover('example.details')
  return <Button onClick={e => open(e.currentTarget)}>Details</Button>
}

function Panel() {
  return <WorkbenchPopover command="example.details" label="Details">
    {close => <Button onClick={close}>Close</Button>}
  </WorkbenchPopover>
}
```

Independent applications opt in. Import `StudioEmbed` from `@studio/sdk/react` with an exact HTTP(S) origin and minimal capabilities. DOM hosts call `bindStudioEmbed(frame, origin, capabilities)` and invoke its disposer on unmount. Each independent boundary must opt in. Only capabilities allowed at every hop pass through. Do not enable this for arbitrary websites, opaque sandboxes or verification screens.

```tsx
<StudioEmbed title="Palette" src="https://app.example/palette"
  origin="https://app.example" capabilities={['notice', 'choose']} />
```

### Automatic embed runtime

Web Preview loads the public runtime before the compiled entry. For another application you control, serve the JavaScript returned by `embedRuntimeScript()` from `@studio/sdk/server` under your existing script policy, before application code. A browser bundle can instead call `installEmbedRuntime()` from `@studio/sdk/dom` once. Do not rewrite user files, inject into unrelated sites or weaken CSP. `StudioEmbed` negotiates with participating pages by default. Set `runtime="off"` for passive content.

A nested document can delegate to a particular child without writing message listeners.

```html
<iframe src="https://picker.example/app" data-studio-origin="https://picker.example"
  data-studio-capabilities="choose notice" data-studio-environment></iframe>
```

Load the runtime in each participating document. Inspect `window.studioEmbed?.state`, subscribe with `useEmbedRuntime()` in React or read `getEmbedRuntime()?.state` in DOM code. Wait for `available` before using `window.studioEmbed.ui`. The capability list is the intersection across boundaries. Set `environment` on the host and opt in at each hop to expose theme and locale as hints. The application chooses how to apply them.

For standalone React apps mount one `OverlayHost` for local structured requests. `useNotice`, `ActionTooltip`, flat enabled `MoreMenu` choices and simple non-destructive text `ConfirmDialog` with the standard Confirm action support delegation. Rich forms, custom actions and nested menus stay local. Use a declared view for a separate full application surface. Never use these presentation results for trusted authorization. For an explicit connection the following lower-level API remains available.

```ts
import { connectStudio } from '@studio/sdk/dom'
const ui = connectStudio()
const index = await ui.choose(trigger, 'Color', ['Blue', 'Green'])
if (index !== null) await ui.notice('Selected')
```

Pass an exact parent origin to `connectStudio` if automatic detection is unavailable. Choices resolve to a zero-based index or `null` on cancellation. `confirm(text, signal?)` returns a boolean. Abort the signal to close `hint(element, text, signal)`. Send display-safe text only. Handle `PERMISSION_DENIED`, `VIEW_UNAVAILABLE`, `INVALID_INPUT` and `VIEW_BUSY`. Keep local interactions available outside Studio. Never treat refusal or timeout as consent. The interface transfers no files, commands, grants, HTML or scripts.

For two-way communication with your own preview document use `usePreviewChannel` from `@studio/sdk/react`. Call `open(event.currentTarget)` on iframe load and use `send` for application data. DOM hosts use `openPreviewChannel` from `@studio/sdk/dom` and call `close()` on disposal. Preview scripts use `connectPreview`. Specify the exact HTTP(S) origin. Only isolated data HTML or sandboxed srcdoc may omit it. Remount when replacing opaque content. Channels grant no workbench authority. Validate application messages and permissions in the plugin.

## Transient notifications

Send brief action results to the active layout through the public React SDK. A copy operation can call `studio.notice(t('Copied'), 'success')` after it succeeds, where `studio` is returned by `useStudio()` and `t` by `useTranslation()`. Use `info`, `success`, `warning` or `error`. For automatic saves use `useSaveNotice()` from `@studio/ui` and call `saved(message, true)` after the write completes.

Keep input errors beside their fields, retry actions beside failed content, and progress, conflicts and access warnings visible until resolved. Use `InlineMessage` or `Alert` for these cases. Never put credentials, protected content or raw service replies in a notification.

Only the layout mounts `NoticeHost` from `@studio/ui`. Pass the current value returned by `useNotice()`. Its optional `position` accepts `top-center` (default), `top-right` or `bottom-right`. In Components, search for `NoticeHost` to try the four tones.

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

## Mind map viewer API

Files provides three viewers. Use mindmap for project folders, mindmap.exchange for XMind, FreeMind and OPML, and optionally mindmap.markdown for Markdown. Set dir to true to query folder declarations. Check the actual project type and permissions before opening.

Declare only calls you use in `consumes`. `files.list-formats`, `files.list-viewers`, `files.detect-format` and the `files.viewers-changed` event target files by default. Pass `{ "dir": true }` for folders. Extensions only identify candidates. With `explorer.projects.read`, use `explorer.list-projects` to confirm `projectType` is `files:mindmap` with entry `map.json`. A same-suffix file or empty folder is not a project. `files.get-capabilities` grants no permissions. Call `explorer.open-with` only on a user gesture with `read`. Convert external formats to a copy before editing. Never use `mindmap` as a plugin ID or write mappings directly.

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

## Interface translation coverage

Use stable English keys in `useTranslation()` from `@studio/sdk/react`. Translate plugin titles, descriptions, contributions, accessibility labels and complete messages. Preserve placeholders such as `{count}` and substitute values after translation. Keep identifiers and user data unchanged. Bundled plugins must update `languages/<locale>/package.json` for en, zh-CN, de, ja and ko. Third-party `ui.languages` contributions may be partial.

`node --test tests/integration/language.test.mjs tests/integration/translation-coverage.test.mjs`

## Shortcuts

Declare plugin-prefixed IDs, title, keys and scope in contributes.keybindings. Mount global handlers in layout.overlay with useKeybinding. Use view for focused commands. Use useShortcutLabel, useCommandPalette and the QuickList and ShortcutBadge controls from @studio/ui. Check nested frames, conflicts, deactivation and permission denial.

`studio docs keybindings --json`

Use `primary` or `keys` and optional `secondary` (for example `Leader J`) with one handler. Check both project mappings and the current leader before suggesting keys.

Plugin authorization · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

On macOS, Windows and Linux run `studio launcher install` only on request. Bare `stu` prints help. `stu .` opens the folder in a browser without changing desktop history. `stu client start` runs the selected client. Launcher requires a folder on first use. Choose last, fixed or always ask in settings. Missing folders reopen the picker. Removing a listing preserves files.

Use `studio launcher start --window -w .` for WebKit or `--browser` for a browser. The local URL from `studio launcher status` opens an independent page.

The Files ONLYOFFICE conversion endpoint is internal. Third-party views must not call it or forward protected previews.

The Files plugin loads SheetJS from its bundled worker and renders DOCX in a sandbox. Keep workbook content and model targets out of shared snapshots.

## Install and update plugins from GitHub

Use a public GitHub release. Publishers run `studio extension pack .` and attach one compiled `.tgz` per release. The tag must match the package version, optionally prefixed with `v`. Studio checks GitHub’s SHA-256 digest and package identity without running repository build scripts. Review the repository, version, permissions and dependencies before running each `--yes` command and authorizing it. For a global installation, replace every `--local` with `--global`.

```sh
studio extension install github:yaocoreai/studio-plugin-photos --local --dry-run
studio extension install github:yaocoreai/studio-plugin-photos --local --yes
studio extension info photos --local --json
studio extension update photos --local --dry-run
studio extension update photos --local --yes
```

You can also supply the repository URL `https://github.com/yaocoreai/studio-plugin-photos` or its release asset URL ending in `.tgz`. Select a tag with `github:yaocoreai/studio-plugin-photos#0.2.1` on install or `--to 0.2.1` on update. Without a tag, updates use the plugin ID to find the latest stable release in the original repository. An install tag does not pin subsequent updates.

Check `source`, `repository`, `tag` and `asset` with `info`. Sources are `github`, `npm` and `local`. Batch updates skip local archives and builds. Existing installation records retain their original source. To switch sources, uninstall in the same scope before installing from the new source.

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

## External links and release updates

On macOS, `studio launcher install` declares the `studio://` scheme. When macOS sends a link to the app, it asks for confirmation and opens it read-only in the global environment. External links do not select a project environment. Keep credentials out of links.

Use an independent trusted key with `studio distribution install release --output my-app --public-key public.pem`. Specify a stable product ID in the release. Repeat with the same destination to update. Run `studio distribution run my-app --public-key public.pem` or switch back with `studio distribution rollback my-app --public-key public.pem`. The switch applies on next launch. User data stays in place and previous revisions remain on disk.

Extensions can list their exposed ordinary slots in `viewDefaults.page` and `viewDefaults.resource`. Entries accept only `slot` and optional boolean `render`. Defaults apply to declarative views without explicit render contributions.

## Installation approval and host access

Manage activation and removal for the extensions in the selected distribution. Dependency checks apply. Settings keeps the active layout. Removing the last layout requires explicit headless confirmation in the CLI. Mandatory file checks remain active when the protection view is disabled.

Review the source, permissions, digest and environment in the workbench for connected single-package installs. Use the local terminal for offline installation, updates and restoration. Approve through the selected identity provider. CLI commands display readable English output by default, including dry runs. Add `--json` for one JSON result on stdout. Interactive approval and background progress use stderr. Guide bodies and file content retain their original language. MCP always uses JSON-RPC. Credential input is hidden. The default provider uses system authentication independently of the vault. The `--yes` flag cannot replace authentication. Use `studio --safe-mode` for global verifier diagnostics. With a working distribution and access to the selected verifier, use `studio --safe-mode restore` to authenticate and restore the disabled or removed global verifier.

Use `runtime: "server"`, `server.entry` and `system.native.run` for a plugin backend that runs local tools. Git and Sitenera use the same Server Worker API as independent packages. Workers run in a separate process with the OS user's file, network and process privileges. Only approve code and dependencies you trust. Studio denies worker execution in read-only and detached sessions and on Windows. Verified distribution workers inherit their installation trust. Project npm workers also need approval for the specific folder and build.

Set `replaces` to the original provider ID for an ordinary view with the same slot and contribution ID. Set a host service’s `visibility` to `private` to restrict it to the owner. Private services cannot be exposed to CLI, MCP or other extensions.

On macOS run `studio distribution app release --output Product.app --public-key public.pem` with an independent trusted public key to create a locally signed app including its runtime. Set `product.icon` to an icns file alongside the manifest. Signed workers run outside the application process after artifact verification. Public distribution requires platform signing and notarization.

## Signed product services

List extension IDs in distribution.json under `servers` to build their standalone server.mjs modules into the executable. Declare `runtime: "server"` for services. The public registry checks caller, grants, version and read-only mode. Modules may export execute, activate and the capabilities and verify pair. Optional `verifier` selects one of those modules. Installation candidates cannot approve themselves. Review privileged code before signing. Verify with an independent kit and trusted key, then launch with the product runtime. Ordinary installs and previews cannot load server modules. See Product server modules in the kit README.

## Local folders and shortcuts

An externalOpen receiver handles approved UI open requests. Select one with defaults.fileOpener when several exist. Extensions can host projects and custom URIs. The file protocol is reserved by Core.

Core manages shortcut registration, scope, both columns, conflicts and dispatch. Contribute keybindings and register handlers with `useKeybinding`. Build settings with `editMapping` and `shortcutConflicts`. Shared edits require `keybindings.settings.write`. A cross-extension global launcher needs the receiver's explicit `publicLauncher` declaration.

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

## Command reference

```text
studio host list | use | remove
studio client list | use | start | enable | disable | revoke
studio trust list | revoke
studio open
studio status
studio doctor
studio update
studio extension toolchain | store | list | info | skill | resolve | call | run | install | update | enable | disable | uninstall | rollback | create | dev | build | verify | pack | deploy
studio file stat | list | read | write
studio docs sdk | ui | interfaces | contracts | slots | services | actions | events | contexts | commands | keybindings | settings | service | action | event | context | types
studio install
studio i
studio rm
studio plugin search
studio uninstall
studio link
studio list
studio info
studio search
studio enable
studio disable
studio run
studio resolve
studio contract list | info | providers | bind
studio distribution dev | build | verify | run | install | rollback | app | command
studio mcp
studio launcher start | install | uninstall | status | list | add | remove | open | rename | move | startup | settings
studio proxy add | list | remove | resolve | open
studio preview open | list | resolve
```

## Project privacy

In Explorer, right-click a supported project and choose **Privacy**. Review one file at a time. CX allows field redaction on direct Markdown and MDX files. Its structural index.json is excluded from whole-file encryption. Direct MX children use their own rules. MX permits all three actions on direct Markdown and MDX files. Encrypted versions are unavailable to ordinary readers until decrypted. Other assets and subdirectories remain untouched.

Declare optional `resourceCapabilities["privacy.resource"]` on project.types with version 1 and an options object. Omit it to hide the project action. Each version 1 rule chooses either exact names or lowercase extensions. Optional exclude removes names case-insensitively from that rule only. Matching rules add their operations together. Omit an operation to disable it. Only direct files participate. Optional children lists resolved owner:id types allowed to contribute their own rules one level down, without inheritance. Each list accepts up to 64 entries. Use an empty rules array only with children.

The provider resolves active declarations again before preview and confirmation. It retains control of file checks, eligible text formats, review, vault sessions, revisions and writes. No plugin callback receives plaintext or keys. This describes project actions only. Opening a file independently still uses the ordinary file commands. A declaration grants no access and does not replace access controls.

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

## Plugins and resources

Use `stu . --filesystem local-fs` to select an active file provider in the distribution. Invalid selections fail on launch. User-approved host providers may replace the filesystem. Approved npm workers can host services. Project plugins can supply mounts and views. Project types can limit indexing with `search: {files: ['.md'], directories: ['.mx']}`. Implement version 1 of resource.open and resource.reveal from resource-contract. Select among competing implementations with `stu contract bind resource.open ID`. Declare host commands in server.namespace and server.cli. Use `stu launcher status` for the desktop launcher.

Use `stu` or `studio`. List package names or relative source folders in the package.json `studio.plugins` array. Run `stu i @scope/name@1` to use devDependencies and node_modules. Commit package-lock.json and restore with npm ci. Use `stu link ./tools/outline`, `stu i owner/repo#tag --r=github`, `--registry URL` for npm mirrors, `-g` for personal scope, `stu plugin search TERM` for discovery and `stu rm ID` for removal. Installation disables lifecycle scripts. Review native code before trusting a directory.

Declare methods, states, events and contributions under studio.capabilities. View methods use runtime view. useCapabilities(owner) exposes services, actions, plugin settings, events and contributions. Read shared contexts with useExtensionContext. Declare consumes and contract versions. Providers can be absent. Use layout.actions with ToolbarAction and badge, and layout.overlay for dialogs.

With a running host use `stu search TERM --scope docs --content --json`. local-fs provides disk access. Project types and mounts declare search as deny, self (entry only, mount default), traverse (host recursion) or delegate. Mount search(path, options) returns up to 100 relative paths. Project search selects immediate child names. Declare consumption of resource.open@1 and resource.reveal@1 for useResources().open(uri, intent). Viewers declare intents. Choose open, browse, preview, edit, compare or reveal.

## Native client plugins

Install at user scope with `stu link -g ./my-client`. Use this package.json declaration

```json
{"name":"my-client","version":"1.0.0","studio":{"id":"my-client","type":"plugin","apiVersion":1,"client":{"entry":"index.mjs","commands":["start"]}}}
```

Select with `stu client use my-client`, run `stu client start` or `stu my-client start`. Review native code before granting user-level execution. Changes require fresh approval. `stu client revoke my-client` invalidates future launches. Disable with `stu client disable my-client`. Project packages cannot register native clients.

```js
const sdk = await import(process.env.STUDIO_CLIENT_SDK)
const session = await sdk.startSession({ id: process.env.STUDIO_CLIENT_ID }, { root: process.cwd() })
console.log(session.url)
process.once('SIGTERM', () => session.close())
```

Use clientView(directory) for a compiled view package. Pass view and request(context, message) in the first argument. Declare manage permission and clientRequest service. Only the owning view may invoke `studio.api('clientRequest', {action, navigate:true})`. Set navigate for transitions. Return `{destination, ticket}` for a target port and one-use session grant. Never persist tickets. Use layout.client, layout.overlay and settings.content for UI. Keep preferences under a per-client user data directory. The signed distribution selects its bundled integration at build time.

### Client lifecycle and distribution

Use `await sdk.launchUrl(session, 'browser')` once per authenticated tab. Pass `'window'` for WebKit. The plain session.url has no client controls. List running sessions with `await sdk.clientSessions(id)`. Check root, access mode, product and environment before reuse. The client chooses its profile string when calling startSession. Close owned sessions on exit.

The view calls `studio.api('clientRequest', {action:'next', navigate:true})`. In request(context, message), validate the action and return `sdk.navigateTo(targetSession, context)`. Keep unsaved changes in place. Only the client's compiled view can call this service. For a subscription use `studio.api('clientRequest', {watch:true, version})` and implement `watch(version, response)`. Release listeners when the response closes. The client owns all action names. See tests/e2e/client-sdk.test.mjs for a standalone implementation.

The macOS shortcut installed by the npm Launcher calls `stu client start`. Handle --browser, --window, -w PATH and confirmed studio:// targets. Open external URIs with the SDK resource option in global read-only mode. Use `stu launcher install` again to regenerate an existing shortcut. A disabled default requires explicit selection.

Signed builds use presets/desktop.json and a trusted clients/ID package. Set clients and defaultClient. The optional studio.client.integration module provides createClient(product), optional lastFolder(), productLauncher(stage, product, prepare, icon), inspectInstallation() and writeLauncher(stage, mode, cliDirectory). The installation object names platform, bundle inside Applications and output suffix. The publisher selects these hooks. User-installed plugins run in a separate process and cannot modify signed releases or update targets.

### Signed native windows

Run `npm run test:mac:orbit` on macOS with Xcode tools after building Studio. The independent Swift/AppKit example in tests/macos/orbit uses WKWebView, a dedicated package, a compiled client view and a private pipe. It installs into a temporary Applications directory, starts through the CLI, then starts directly after removing the build kit. The test uses ephemeral Ed25519 release keys and ad hoc macOS signing. It does not issue a Developer ID signature or notarize the app.

Select the same defaultClient in the packaging kit and signed runtime. The packaging hook must call prepare(resources) within the staging directory before signing. Start the embedded runtime with `distribution run RELEASE --desktop --public-key KEY`. IPC alone does not select a client. The trusted integration receives `createClient(product, sdk)` and may return an asynchronous `openSession(session)` method. Pass `await sdk.launchUrl(session, 'window')` privately to the native window. Never log tickets. Without this method Studio opens the browser. Keep WebKit network exceptions scoped to localhost and its subdomains for isolated views. Set the Swift deployment target explicitly.

## Appearance providers

Use `stu i @scope/name` for a project or `stu i -g @scope/name` for personal use. Restart after changing source packages. A data-only plugin needs a single package.json with a version, studio.id, studio.type set to plugin, apiVersion 1 and studio.contributes.slots.

- `ui.languages` accepts partial messages for any locale including en and zh-CN. Use distinct plugin IDs. A chosen provider wins over project, personal and preset contributions, with stable owner IDs breaking ties. Missing entries fall back to English. Trust prompts use distribution translations.
- `ui.themes` accepts light and dark HSL component strings such as `210 70% 40%`. Optional numeric metrics include radius, controlHeight, spacing, fontSize, lineHeight, borderWidth, shadow and motionDuration. Do not inject CSS or scripts.
- `ui.icons` maps semantic keys such as `folder-open` to 24-unit SVG path data under paths. The selected pack takes precedence per key. `ui.fonts` declares a sans or mono role and a WOFF2 asset in resources.
- Use `AppearanceSettings` from `@studio/ui` in a trusted settings host or provide `settings.appearance`. Use `owner:id` for layout, theme and font choices. Only grant preference writes to reviewed views. Wrap sensitive prompts with `TrustedText` from `@studio/sdk/react`.

Run a project service with npm scripts or a project CLI. The OS owns installed applications.

For a reviewed product build, run `npm run build -- --ui-provider ./vendor-ui` in the Studio source tree. Export named React controls from vendor-ui/index.tsx with signatures compatible with @studio/ui. The build rejects unknown or incompatible exports. Compile the views with that SDK before signing. Existing precompiled views retain their bundled UI. Never select executable UI from a workspace setting.

Use `SettingsPanel` with category="appearance" to mount the shared panel in another layout. A theme may provide `recipes` for button, input, select-trigger, dialog-content, tabs-trigger and dropdown-menu-item. The component metrics are radius, spacing, lineHeight, fontSize and motionDuration. Example: `{"slot":"ui.themes","id":"compact","recipes":{"button":{"radius":6}}}`.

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

## SDK entry points and npm server workers

Import file APIs, request, call, subscribe and whileVisible from `@studio/sdk` or `@studio/sdk/core`. For a framework-independent view use `studio.adapter` set to `dom`, declare renderable `contributes.slots` and export a default array of entries with slot, id and mount(element, context). The context includes props, state, sdk and an AbortSignal. Return optional update(props, state), suspend(), resume() and dispose() methods. See `@studio/sdk/dom` for types. React hooks and components use `@studio/sdk/react`. The shell can use React independently of the project.

Install a reviewed package with `stu install PACKAGE`, or run `npm install -D --ignore-scripts PACKAGE` and list its package name in package.json under studio.plugins. Use a unique plugin ID and a package name resolved in node_modules. Declare studio.runtime as server, include system.native.run in permissions and add read for file access. Set server.entry to a top-level .mjs file. Declare server.exports, optional server.namespace and server.cli, and an optional private server.endpoint matching /ID. Declare slots directly. Use `ActivateWorker` from `@studio/sdk/server` for the named activate export. Return host for routes and management, invoke for public services and handle for the private endpoint. Await service results across process boundaries.

Launch `stu .` in a local terminal. Review folder trust and each server build before choosing persistent approval, one session or cancel. Approval is scoped to the project, package, version, compiled content, permissions and installation scope. Unapproved packages stay inactive. Workers run with the user's OS privileges in separate processes. This provides lifecycle isolation, not a security sandbox. Run `stu trust revoke .` and restart to withdraw grants. Use stu host for user-approved in-process providers.

In a disposable profile disable proxy and web-preview with `stu extension disable proxy` and `stu extension disable web-preview`. The source examples in examples/npm/harbor and examples/npm/lantern implement the same CLI namespaces with distinct IDs. Configure studio.config.harbor.routes and studio.config.lantern.service. Run `node --test tests/e2e/npm-servers.test.mjs` after building to test both npm archives in a temporary project.

Create a DOM plugin with `stu extension create sample --dom`. The generated TypeScript project includes only the neutral SDK and server declarations. Run `stu extension build sample` with no React installation. Choose `--ui` for the React starter. Inspect module names with `stu docs sdk mountView --json`.

A worker can declare server.requestLimit in bytes and the pair server.uploadHeader and server.uploadLimit for its private endpoint. The handle(files, body, upload, call) callback can call services on behalf of the authenticated view only during that request. The host supplies caller metadata to invoke and sends active IDs and generations to reconcile. Use a reviewed host provider for synchronous filters, primary storage or identity verification. Workers use read-only file helpers, explicit contracts and routed services. OS permissions still apply.

## User-selected host providers

Use an ordinary npm package with `studio.runtime` set to `host`, permissions `system.native.run` and `system.host.run`, and a top-level ESM file in `studio.server.entry`. Review all dependencies first. Host code runs with the user's full process privileges across projects. Folder trust cannot enable it. Keep ordinary workers on `runtime: server`.

The repository examples are for a disposable account. Pack examples/npm/grove, veil and keygate with npm pack. Install the three tarballs together using `npm install --prefix "$HOME/.studio" --ignore-scripts` followed by their paths. Run `node "$HOME/.studio/node_modules/studio-demo-keygate/enroll.mjs"` from a local terminal to enroll a separate test passphrase. Never use production notes with the sample filter. It only masks sample fields and rejects protected writes. No keys, mappings or vault data are migrated.

```text
stu host use studio-demo-grove studio-demo-veil studio-demo-keygate
stu host list
stu host remove grove veil keygate
```

The previous verifier approves the whole change. Optional prepareHost() runs after approval and before the profile is committed. Restart sessions after changes. A compiled snapshot remains selected across npm updates and removal. Repeat use for updates or remove by plugin ID before uninstalling. Back up ~/.studio-trust securely. Restore a damaged approved snapshot from a trusted backup, never disable checks to recover access.

- Set server.replaces to the displaced ID. server.after lists required IDs. server.needs lists contract and integer version pairs requiring one provider. Cycles, missing dependencies and conflicts stop activation.
- For server.filesystem set to file, return storage(context) from activate. Start with context.local(driver) for a Node-compatible driver. Keep all port methods when decorating it, including ranges, previews, revisions, search and streaming. An optional filesystem(port) adapts the six public operations. Async middleware runs before in ascending order and after in reverse. It covers the service API. Internal calls use the storage port directly.
- With server.filters enabled, supply synchronous file.guard, file.afterRead, file.beforeWrite, file.beforeImport and file.beforeExport filters. Use file.reference for reference formats. Throw to stop an operation. A custom storage implementation must enforce the filters itself.
- With server.verifier enabled, export capabilities and verify. Authenticate the user before returning the received challenge and digest. Never store plaintext or accept a candidate as its own approver.

## Authentication providers

Studio requests authentication for sensitive operations. Opening a regular folder does not initialize credentials. In Settings → Workbench → Authorization, select a method or reconfigure the current password. This applies across projects. Changing the method verifies the current one first. Switching back also verifies the operating system. Studio never asks for an OS password in a web form or terminal prompt.

- macOS uses LocalAuthentication. The system chooses Touch ID, Apple Watch or the account password.
- Windows 11 uses Windows Hello through the desktop window API. Windows PowerShell and a configured Hello method are required. A device PIN is supported where configured.
- On Linux, an administrator can review and install the supplied dist/providers/authorization/ai.yaocore.studio.policy under /usr/share/polkit-1/actions/. Use an active session with a Polkit agent and pkaction and pkcheck. The policy uses auth_self without a cached grant. It does not grant root access. No policy is installed automatically.

When no system method is available at initial setup, enter and confirm a separate Studio password of at least 12 characters locally. A salted scrypt verifier is stored under ~/.studio/authorization. Once selected, an unavailable method, cancellation or an invalid answer stops the request. Restore access to the selected provider before retrying. Do not send credentials to an agent. Vault access, encryption keys and recovery codes remain separate. Revoking trust and changing authentication are separate actions.

### Verifier contract

Select one reviewer using server.verifier on an approved host package or the verifier field of a trusted distribution. The previous verifier approves provider changes. Export both functions from the server entry.

- capabilities(options) returns method, available, interaction and methods. Each method provides id, title and available. Use an empty array for providers without configurable methods. Only public metadata reaches the settings UI. An optional revision binds verification to the selected state.
- verify(request) receives action, scope, root, permissions, details, capability, challenge, digest, prompt, signal and valid. A method is included for a settings change. Recheck the current method before saving, call valid immediately before committing, respect cancellation and throw on failure. A successful response must echo exactly the supplied challenge and digest after authenticating the user.
- For interaction prompt use the hidden prompt callback. Pass a repeat label when enrolling a new password. For system or external the workbench first confirms the reviewed plan and the provider then performs its own identity check without a password field. CLI, launcher and browser approvals use the same verifier. Keep credentials outside project manifests, logs, receipts and command arguments.

## ResourceView · CX / MX

A CX folder needs only index.json. Use File nodes for optional content. MX selects a readable language file and delegates it to the active viewer. The language selector shares the file toolbar. Switching back to automatic selection clears the local override. Relative links and writes use the actual Markdown or MDX path. Neither plugin requires the other.

For an independent folder viewer, register project.types and resource.views. Declare viewerCapabilities.embed only for safe embedding. Pass the real listed child and the parent Item to ResourceView as item and container. Pass presentation with resource, title, instanceId, mode and selector (label, value, options) plus onSelectOption. A viewer declaring inlineToolbar displays the selector and calls returnViewResult after resolving any unsaved changes. Otherwise provide a local selector. Never bypass read-only, guarded or blocked flags. See tests/fixtures/variant-view.

Set `search.projects` to true to include direct child projects with their own declarative search rules. Plain folders remain outside this delegation. For one-level privacy delegation, the parent declares `includeOptedInChildren` and the child declares `allowInParent` under `privacy.resource` options. Both flags must be true for this route. The child's rules alone govern its files.

A custom preview slot can pass `forwardResourceLinks` and the actual child `item` within a ResourceLink provider. The child calls `useResourceLink()` from a user gesture. The host derives the source path from its own item, checks frame origin and access, and rejects blocked, guarded or filtered sources. Resource views forward links automatically. Declare `viewerCapabilities.embed` as false to require a separate view for a file or folder. To replace Markdown rendering alone, contribute to `file.preview` with a matching file extension.

For source editing, register a resource viewer with role `editor` and `viewerCapabilities.edit`. An eligible preferred editor takes priority. Use `returnViewResult('return-to-preview')` after saving to exit the embedded editor. Set `viewerCapabilities.text` for text comparison through filtered reads. This flag grants no file access.

## Resource services in a Server Worker

A single package can declare a view, slots and `server.entry`. Export `activate` using the `ActivateWorker` type from `@studio/sdk/server`. Return `execute(request, ctx)` for services that omit the service-level runtime. Declare input and output schemas, a read, write or pure effect, and private visibility for owner-only calls. Use `invoke` for services explicitly marked `runtime: "server"`. Distribution builders must keep workers out of the in-process `servers` list.

The host supplies `WorkerRequestContext` for one request. With the resource service and read permission, use `ctx.resources.read`, `list`, `previewText` and `previewFile`. Write operations also require write permission for `checkWrites`, `savedBytes` and `verifySaved`. Use the snapshot revision to detect concurrent edits. Pass `signal` and `onProgress` for long reads. Use `ctx.project` for owned project operations and `ctx.services.call` for declared dependencies. Missing providers, stale revisions and denied calls must stop the operation. Never retry through direct disk access.

Project mounts use Server Worker processes. Declare `mount.entry` as a relative .mjs path and request `read` and `system.native.run`. Add `write` for writable resources. Export `mount` using the `WorkerMount` type from `@studio/sdk/server`. The host reviews the compiled package separately from folder trust. A changed build requires a new grant. Closing a mount retires the process. Read-only and detached sessions do not start these workers.

Declare `service.lease` version 1 in `consumes`. In a write operation with read, write and `system.native.run` grants, call `ctx.services.call({ contract: 'service.lease', version: 1 }, { session, active, routes })`. The selected proxy owns the routes. Use a random UUID per session, an array of active names and an array of `{ name, path, port, publicHost }` entries. The result contains `{ name, url }` entries. Renew with `{ session, active }` and close with `{ session, active: [], release: true }`. The host supplies caller identity. If the provider disappears, discard leased origins. Never forward credentials to a replacement automatically.

Request-only workers start on demand. Observe `ctx.signal` and release sessions in `dispose()`. Disabling or replacing the owner retires the worker and its process group. Detached children are outside that guarantee.
