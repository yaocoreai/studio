# Studio

**English** · [Simplified Chinese](README-zh.md)

**A local knowledge base and extensible workbench for working with AI.**

Use Studio in the browser in Codex, Claude, WorkBuddy, or Doubao. It brings interactive documents, an infinite canvas, task boards, file management, redaction, encryption, and plugins together in one place.

Turn an existing folder into a personal knowledge base. For taking notes, writing documents, and organizing project materials, Studio offers a local alternative to Feishu Docs, Notion, Obsidian, and Yuque.

Redact sensitive details before asking AI to work with your files. You can review, edit, and debug the results in Studio, then package useful tools and workflows as plugins for other projects and users.

> **Keep your knowledge local, stay in control of your privacy, and work with AI.**

[Quick start](#quick-start) · [Folders and environments](#folders-and-environments) · [AI discovery](#ai-discovery) · [Develop plugins](#develop-publish-and-install-plugins) · [Manage extensions](#manage-extensions) · [Updates and removal](#updates-and-removal) · [Development and testing](#development-and-testing)


In Explorer and the AI project tree, use Cmd/Ctrl-click to toggle items, Shift-click for a range and Cmd/Ctrl+Shift-click to add a range. Cmd/Ctrl+A selects eligible rows in expanded branches. Escape clears the group. Right-click the selection for batch actions. Drop on a folder to move, or hold Option/Ctrl to copy. Drops between trees default to copying. Drop files on a canvas to arrange them. Confirm copying external files into the AI project first.

Right-click a resource for Copy address or Properties. Use Cmd/Ctrl-click to select several items, then Copy AI instructions. The clipboard contains one Studio URI per line followed by a single `studio extension skill studio`. Saved text can reference a selection such as `studio://file/dev/game/main.ts#L25-L48`. Run `studio extension skill document` for the document extension.

For local files, read only the requested range. `#L25` selects one line, `#L25-L48` includes both lines and `#L25C5-L48C12` uses one-based UTF-16 columns with an exclusive end. Run `studio file read URI --json`. Verify the selection. If asked to edit, pipe only the replacement to `studio file write URI --revision TOKEN` using the identical quoted URI and its returned revision. Empty input deletes the selection. Use printf for exact text. Reread on conflicts. Never drop the fragment or retry a denied edit as a full write. Other providers own their fragments.

UX and AX are independent plugins. Use Folder actions (⋯) in Project files to create a page, import files or paste. AX also copies a source page into a language variant such as `index-zh.mdx`. Translate the copy separately. Both plugins keep imported attachments in `asset/` and MDX files in the project root.

UX opens the canvas by default. Use `index.mdx` as the homepage. Keep the brief in `theme.mdx`. The Play tab starts at the latest home version. Play from here starts at the selected version of the current page. Edit opens the Files source editor in the same canvas window. After saving, Preview returns to the selected image version. Page images and hotspots render directly. Page creation, renaming, file properties and hotspot settings use workbench overlays. Hotspots are hidden until toggled. Canvas relationships come only from `canvas.lines` in `index.json`. Back restores the previous version and scroll position for this session. Drawing an overlapping hotspot shows a warning. The UX tree protects the three root files and checks page versions, theme links, canvas nodes and board attachments before moving or deleting referenced files. Each root MDX except the brief is one page with a fenced `json ux-page` block. The latest image is shown at its natural aspect ratio. Choose a version in the window header or import a new one. Draw a hotspot and select its destination. Clicking it focuses the page. Images live in `asset/`. Each page stores its own versions and normalized hotspots. The project, canvas layout, manual lines and board share one revision in `index.json`. Preserve other sections when saving.

## Why Studio

- **Local files** — Open existing folders directly without moving your files to the cloud.
- **Privacy** — Redact individual fields, encrypt entire files, and temporarily view originals while AI works with redacted data.
- **Knowledge management** — Organize Markdown notes, interactive documents, and supporting files in folders.
- **Infinite canvas** — Arrange documents, images, references, and interactive content side by side.
- **Task boards** — Track progress and link tasks to the files you need.
- **Debugging** — Inspect, edit, preview, and debug AI-generated work in the same workbench.
- **Extensions** — [Package tools as plugins](#manage-extensions) to reuse them across projects and share them with others.

For example, before asking AI to extract requirements from a customer interview, choose **Privacy → Redact fields** in the file menu. Check names, contact details, and context that could identify the speaker. Share the redacted transcript with AI, compare the proposed solution with the interview on the canvas, and put follow-up tasks on the board.

Automatic detection can miss sensitive information. Creating a vault leaves existing plaintext files unchanged. Review what you are about to send. See the [privacy guide](docs/features.ax/index.mdx#privacy).

Press Space on a focused file in Explorer to preview it. Use the arrow keys to step through the folder. Open the tab bar’s three-dot menu to choose **Tab mode** (default), **Difference mode** or **Canvas mode**. Compare two open files using their saved versions, or arrange all open ordinary files on one canvas and edit them there.

In Markdown, MDX and HTML previews, use `#section` to jump within a page or `./guide.md#section` to follow a relative link. Confirming opens an Explorer tab. Inside an interactive document, files within the project open on its canvas. Existing windows are brought into view.

## Workbench and extensions

Use `studio extension create my-plugin --local` to create source in `.studio/plugins/my-plugin/` or `--global` for `~/.studio/plugins/my-plugin/`. Run `npm run dev` in the Studio checkout and confirm trusted sources and build dependencies to preview them without installing. Ordinary startup uses installed and bundled plugins only.

An open folder follows local installs, updates and removals without restarting, including creation or removal of `.studio/extensions.lock.json`. Window settings and storage stay in their original location. The app loads installed packages only. In `npm run dev`, adding a source under `.studio/plugins/` prompts for trust. Removing its directory ends the preview. Save pending edits to let the view refresh.

`npm run dev` prints the local URL without opening a browser. Press Ctrl+C to stop the server. Closing a browser tab leaves the terminal session running. If npm exits unexpectedly, the launcher stops its build and server children. Source changes use filesystem notifications with a 30-second reconciliation scan. When notifications are unavailable the launcher falls back to polling.

Installation and deployment reuse content in `~/.studio/store/<digest>/`. The project lock `.studio/extensions.lock.json` and rollback snapshots hold installation records only. Authorizations remain environment-specific. Uninstall leaves shared content and sources intact. Old directories are not migrated automatically.

Run `studio extension store list` to see package sizes in bytes, installation and rollback references, and reclaimable space. Preview with `studio extension store prune --dry-run`, then run `studio extension store prune` to remove unused packages. All three commands support `--json`. Cleanup is manual. Disabled installations and available rollback snapshots retain packages, including after uninstall.

Studio registers environments in `~/.studio/store-index.json` before publishing packages. Prune rechecks the global environment, registered lock files and rollback snapshots under a shared writer lock. It skips untracked packages and stops on invalid indexes, unverifiable volumes or damaged packages. Open moved or copied projects in writable mode before pruning. Studio cannot discover copies it has never opened.

The bundled [Git extension](plugins/git/README.md) opens a local repository’s `.git` directory in an Explorer tab for review, batch staging, commits, pull, push, branches, tags and merges.

Git uses icons and text for progress, success, warnings, failures, cancellation and paused refreshes in both themes. History arrows identify outgoing and incoming commits relative to the current branch’s upstream.

Explorer loads tabs on demand and retains ordinary views and their caches until closed, without idle or tab-count eviction. Changes and permission updates invalidate affected data. Protected content is excluded.

Opening `.git` loads the repository. On macOS and Windows, retained local views use native directory notifications to invalidate cached pages. Hidden views run no Git queries. Returning reuses unchanged list pages unless notifications were unavailable, interrupted or the view was evicted. Visible views refresh after changes and Git operations. Manual refresh remains available. Explorer shows no change markers.

Build and development logs default to English. Start with `npm run dev` or `studio .` and open `.git` in Explorer. The bundled extension opens directly in a writable folder. Revoke or restore access in **Settings → Git**.

The default distribution includes `layout`, `dashboard`, `explorer`, `privacy`, `files`, `document`, `git` and `ux`. Core provides file services, shortcut dispatch, permission checks and the root slot `shell.root`. Layout mounts the interface and Explorer displays the directory tree. Services and the CLI remain available without a layout. Bundled and third-party extensions use the same public contracts. Declarations, grants and distribution configuration determine access.

Normal launches use `~/.studio/` as the base. Only a project with `.studio/extensions.lock.json` adds local extensions. Local records take precedence by ID. Empty or unmanaged project directories stay untouched. Linked or invalid locks are rejected. Bundled extensions load directly from the installation. Extension management targets the global environment unless you explicitly select a project with `--local`.

Choose the start page in Settings → Extensions → Layout → Navigation. At the bottom of extension settings, Developer lists Developer interfaces followed by AI guide. Only active extensions with a guide show the second item. Reading a guide leaves project files unchanged. Use Settings → General → Workbench to preview and select what goes into `AGENTS.md`.

Discover extensions with `studio extension list --json`, resolve resources with `studio extension resolve TARGET --json` and read guides with `studio extension skill ID`. Create a standalone extension with `studio extension create vendor --ui`, install its dependencies and run `studio extension build vendor`. Use `studio extension dev` and `studio extension deploy` for source previews and deployment in a selected environment. Build a distribution with `studio distribution build`.

## Quick start

Install Node.js 24 or later. Run these commands in a terminal, replacing the example path with an existing project directory.

```sh
npm install -g @yaocoreai/studio
cd "/path/to/my-project"
studio .
```

On macOS, Windows and Linux (x64 or arm64), npm installs the prebuilt encrypted database driver with Studio. No separate database, Python or compiler is required. Media review uses browser codecs. Optional AI review requires a user-selected model endpoint. For remote services, prefer HTTPS and confirm the destination before sending data.

Studio prints the folder, environment path, and local URL, then opens your browser. Press `Ctrl+C` to stop the server started in that terminal.

On the first writable launch, Studio initializes `~/.studio/` if the project has no managed environment. A normal launch leaves the project’s `package.json` untouched and does not create `.studio/`, `.agents/`, or `AGENTS.md` in the project.

On macOS, optionally install `~/Applications/Studio.app`. Run the install command again to change modes.

- `studio app install` opens the default browser, like `studio app install --browser`.
- `studio app install --window` uses a standalone system WebKit window with temporary website data. Use the Studio menu to copy the folder URL or open it in a browser.


- Copy a live card URL or use `studio app status`. Open it in the Codex browser on this Mac to access that folder independently while its server runs. The link carries no app management privileges. Each page keeps its own drafts. Saves check file versions.
- `studio app uninstall` removes only the launcher. Reinstall after moving Studio or Node.js.

| Task | Command |
| --- | --- |
| Open another folder | `studio -w "/path/to/another-project"` |
| Browse in read-only mode | `studio . --readonly` |
| Choose a port and open the browser yourself | `studio . -p 5287 --no-open` |
| Inspect the folder, environment, and extensions | `studio doctor` |
| Check the version or get help | `studio --version`, `studio --help` |

To pin Studio as a development dependency in an existing npm project, run `npm install -D @yaocoreai/studio`, then `npx studio .`. The project dependency determines the program version. The folder and environment rules below still apply.

### Show files in a running workbench

Run `studio status --json` and `studio open --json "docs/report.md" "images/"` from the current directory. Use `-w DIR` to specify the root and `-p PORT` to select among instances. The open command starts a missing server or browser automatically. The last valid path becomes active. Acknowledgements confirm tabs, not preview rendering. After upgrading, restart the server to load the new commands and the [workbench skill](packages/cli/guides/workbench.md).

Repeat `studio .` or `npm run dev` to reuse a compatible folder service. The second command prints its URL and exits. Development and regular launches stay separate. Use `studio status --all --json` to list instances and `-p PORT` to select one. Use `-w DIR` to choose the workspace. Read-only mode, explicit environments and port choices constrain reuse. A single-file launch stays independent.

For Codex, run `studio open "docs/report.md" --no-open --json`. Open `resources[0].url` in the built-in browser and check the rendered document. The top-level `url` points to the workspace. This starts a missing service without launching the system browser or changing existing tabs. A ready link confirms path validation only. Links are local to the running instance, expire on restart or eviction and recheck access when visited. Request a fresh link if necessary. Omit `--no-open` to open or focus a tab in the existing workbench.

### Interface language

Studio follows the host system language at startup. Unsupported languages, including Traditional Chinese, fall back to English. A manual selection takes precedence until you choose **Follow system** in **Settings → Appearance → Language**. Studio includes English, Simplified Chinese, Japanese, 한국어 and Deutsch. Switch languages under **Settings → Appearance → Language** without installing any language packs.

Studio stores your preference in the `language` field of `~/.studio/config.json`. It applies across restarts, folders, and local environments. Changes in read-only mode or without permission to write user preferences last only until the server stops. Switching languages leaves document contents, filenames, and project data intact.

## Folders and environments

Studio uses OS paths. Run `studio` for an empty window, `studio .` for a folder or `studio ./report.md` for a file. An absolute path and its `studio://file` URI refer to the same object. The current directory resolves relative names without restricting absolute paths. A single file uses its parent as a base without loading project settings. Empty windows require absolute paths. Permissions, filters, read-only mode and revision checks apply everywhere.

An **environment** stores extensions, preferences, and folder state. In this table, `./` represents the selected current directory.

| Launch command | Environment for settings and state | Extension sources |
| --- | --- | --- |
| `studio .` without `./.studio/extensions.lock.json` | `~/.studio/` | Global |
| `studio .` with `./.studio/extensions.lock.json` | `./.studio/` | Local first, with missing extensions supplied globally |
| `studio . --global` | `~/.studio/` | Global only |
| `studio . --home "/path/to/environment"` | Specified directory | Specified environment only |

The three environment flags are mutually exclusive and apply to the current command. The local `./.studio/` must be a real directory. A symlink to the global environment is unsupported. When Studio combines environments, a local extension takes precedence over a global copy of the same type and ID, even if the local copy is disabled or awaiting approval.

For example, projects A and B without local environments share global extension settings but keep separate tabs and recent files. After installing a local extension with `studio extension install PACKAGE --local` in A, the next `studio .` launch in A follows the second row above.

| Path within an environment | Contents |
| --- | --- |
| `plugins/` | Extension files |
| `extensions.lock.json` | Extension sources, versions, enabled states, and file baselines |
| `config.json` | Shared environment preferences |
| `cache/<hash>/state.json` | Interface state for one folder |
| `AGENTS.md` | Studio instructions for this environment |

**The vault is independent of the environment.** Each system user has one vault at `~/.studio/privacy/vault/`. The server manages keys for new vaults in `~/.studio/keys/`. Unlock sessions are separate for each window. Unlocking the vault does not grant decryption rights to AI, skills, or third-party plugins. See [files and privacy](docs/features.ax/index.mdx#privacy).

## Extension UI components

Open Components and select a card title for its MDX detail page. Advanced components includes `AppTable` (alias `DataTable`), `AppForm` (`Form`) and `AppDataView` (`DataView`) from `@studio/ui`. The examples use local records. Extensions supply their own permissions, requests, persistence and validation.

AppForm uses one column below 40rem of available form width and two from 40rem. Explicit layout.columns and columnSpan follow the form container at 40, 48, 64, 80 and 96rem (sm through 2xl). A numeric column count stays fixed. Standard controls are 32px high with 14px text and 28px high with 13px text in compact mode.

Use Button, IconButton and Input from `@studio/ui`. Use `MoreMenu` in context mode for right-click menus, `ActionTooltip` for hints, `InlineMessage` with kind alert or status for inline feedback, and `Disclosure` for collapsible sections. Menu actions can use `pickFiles` to receive selected files. Pass only prepared blobs or data URLs to `downloadFile` after permission and export checks.

Use `@studio/ui` for overlays. Choose `Modal`, `DialogForm` or `ConfirmDialog` for dialogs. Pass title, open and onOpenChange to `Sheet`, with optional side left or right. Use `Shadcn.Drawer` for drawers, `PopoverPanel` for anchored panels and `StatusOverlay` for non-interactive hints. Send notifications through `useStudio().notice` to the layout’s `NoticeHost`.

For `settings.content`, use `PreferenceGroup` from `@studio/ui` to group options, `PreferenceRow` for labeled controls and `PreferenceSwitch` for toggles. The optional `description` stays with its label. Match the input ID to `htmlFor`.

## AI discovery

All eight default plugins provide guides in English, Chinese, German, Japanese and Korean. List available guides with `studio extension list --skills --json`, then use `studio extension skill explorer` for resource handling. Direct queries work with discovery off.

For a project plugin, review the dry run and run `studio extension deploy ID --yes --json`. For preview only, use `studio extension dev ID --yes --json`. Use the plugin ID from the same installation as the open writable folder. Trusted ordinary local builds run automatically. Only request review if the workbench prompts. Wait for the command to finish. Never request passwords or codes in chat. A Mac app window works without a terminal. One preview lasts until replacement, deployment of that ID or shutdown. Open its URL and select its port with `-p PORT`. Use `studio open PATH --verify --json` for one resource at a time. Compare verification.viewer with `studio extension resolve PATH --json`. Test interactions separately.

The workbench also handles single-package `studio extension install PACKAGE --local --yes`. Check the target scope before approving. A signed product uses its own trust boundary. Custom environments, collections, recovery and offline CLI operations retain terminal verification. Only a distribution view with the exclusive `install.approve` grant, the `installReview` service and management permission can claim a request. The workbench accepts one request at a time for up to two minutes. Cancellation, a changed source, a disconnected caller, an expired request or a replaced reviewer prevents approval. The verifier checks the approved package and configured factors separately from any unlocked workbench session.

An interactive `studio .` previews the workbench instructions before asking once per writable folder. Enter Y to append them or N to remember a refusal locally. Reload existing AI sessions. Scripts, previews, read-only launches, empty windows and single files skip the terminal question. Workbench settings and the terminal share the decision. Proactive hints are optional. Use `studio extension list --skills --json` for available summaries. Resolve a file URI or path with `studio extension resolve TARGET --json`. Keep the original selection even when a containing project is returned.

Run `studio extension list --sources --json` to find existing project plugins before creating one. The commands `studio extension create inspector`, `studio extension dev inspector` and `studio extension deploy inspector` default to the project. Use `--global` for personal plugins or `--standalone` with create and dev for independent packages. Edit the generated skill/SKILL.md. Review source and dependencies before installing them in the returned source directory. Share source and the package lock with teammates. Use `npm ci` in a reviewed checkout. Preview or deploy with `--dry-run` first. Interactive approval trusts the build. Automation requires explicit `--yes` after review. The open folder picks up deployed changes. Check `studio extension info inspector --local --json` and `studio extension skill inspector`.

When you first open a writable folder in the UI, preview and confirm the workbench guide before Studio writes to `AGENTS.md`. Declining is remembered locally. In Settings → General → Workbench, inspect the actual block, browse guides and subguides and independently toggle the workbench guide and proactive extension skills. Skills start off. Enabling one adds only a short description and lookup command. Turning all off removes the block and preserves surrounding text. Repair incomplete markers manually. Even without setup, you can query trusted active guides and copy Studio addresses and AI instructions from Explorer.

```sh
studio extension list --json
studio extension skill studio
studio extension skill studio/development.md
studio extension skill studio/skill.md
studio extension skill document
studio extension skill document/references/views.md
```

```markdown
<!-- studio:begin -->
Use local paths for files. For studio:// resources or managed projects, run `studio extension resolve <target> --json`.
For project tools, editors and plugin development, read `studio extension skill studio/development.md`. Use project scope unless global scope is requested.
Read `studio extension skill studio` for workbench commands. Discover capabilities with `studio extension list --skills --json`. Read only the relevant guide with `studio extension skill <id>` or `studio extension skill <id>/<guide>.md`.
<!-- studio:end -->
```

## Keyboard shortcuts and command palette

Both shortcuts are active by default. Press and release `Alt+J` (⌥J on macOS), then press `F` for files, `P` for the command palette or `S` for settings. The overlay lists available continuations. Escape, focus changes and timeout (2 seconds by default) cancel the sequence. Text fields retain the default Alt combination.

In Keyboard shortcuts, toggle each column separately, record a chord or a sequence in either column, change the leader and timeout, or test which keys reach Studio. A prefix takes priority over a single chord. The manifest accepts `primary` or `keys` for the first column and optional `secondary` for the second. Use `Leader` followed by a space and a key. Register the handler once.

Press `Mod+P` to open a file by name or path. With an empty query you get recent items. Use the arrow keys, Enter and Escape. `Mod+Shift+F` includes folders. Neither search reads file contents. `Mod+Shift+P` or `Mod+K` opens the palette with mounted global commands and commands from the originating view. Use ⌘ on macOS or Ctrl elsewhere. The browser or OS may reserve some combinations.

In Settings → Keyboard shortcuts, search by plugin, command or chord. Click a shortcut to record. Changes apply to the current environment unless that key already has a project override. In that case, only the override changes. During recording, Backspace clears the binding, Shift+Backspace removes the active override and Esc cancels. The focused view wins over global bindings. Within a scope, project overrides win over environment overrides and manifest defaults. Official owners then IDs break ties. Only one command runs. Read-only changes are temporary.

Add the following field under `contributes` in your plugin manifest. Mount a global handler in a persistent `layout.overlay` contribution or a view handler in its own view. Prefix IDs with your plugin ID.

```json
{"keybindings":[{"id":"notes.find","title":"Find notes","primary":"Mod+Shift+J","secondary":"Leader J","scope":"global"}]}
```

```tsx
import { useKeybinding, useShortcutLabel } from '@studio/sdk'

function useNotesShortcut(open: () => void) {
  useKeybinding('notes.find', open)
  return useShortcutLabel('notes.find')
}
```

```sh
studio docs keybindings --json
studio docs keybindings explorer --json
studio docs sdk useKeybinding --json
studio docs ui QuickList --json
```

## Help and developer interfaces

Open **Settings → General → Help** to browse Guide, Framework, Plugins and AI guide offline. Search across sections and copy snippets. Expand **Developer interfaces** at the bottom of a plugin’s settings to inspect declarations and status. Studio generates SDK and UI references from shipped TypeScript declarations and discovers plugin interfaces from manifests.

```sh
studio docs sdk usePluginSettings --json
studio docs ui Button --json
studio docs slots
studio docs interfaces explorer --json
studio docs services files
studio docs commands explorer
studio docs settings outline
```

The last query assumes the outline example is installed. Providers document extension points in `exposes.slots` and render a `Slot`. Contributors register `contributes.slots`. Request host operations in `services` and publish cross-plugin services in `provides`. The following caller manifest fragment and hook illustrate discovery and access. Handle unavailable providers, denied access and invalid arguments.

```json
{
  "consumes": ["explorer.validate-name"],
  "consumesSettings": ["outline.showTitle:read"]
}
```

```tsx
import { useExtensionCatalog, useExtensionServices, usePluginSettings } from '@studio/sdk'

function useOutlineTools() {
  const catalog = useExtensionCatalog()
  const services = useExtensionServices()
  const prefs = usePluginSettings('outline')
  return {
    available: catalog.plugin('outline')?.active,
    checkName: (name: string) => services.call('explorer.validate-name', name),
    readTitleFlag: () => prefs.get('showTitle')
  }
}
```

Public settings are environment-scoped. The scaffold uses `showTitle` to show the project title. Cross-plugin writes also require `outline.showTitle:write`. Never expose keys, protected text or temporary grants. See the [public contract](docs/runtime.ax/index.mdx#public-interface-catalog).

### Global prompts from nested iframes

Merge these fields into `plugin.json`. Import `GlobalPrompt` from `@studio/ui`, mount it after a user action, and unmount it in `onConfirm`, `onCancel` and `onError`. The layout shows the host-verified plugin ID.

```json
{
  "consumes": ["layout.show-prompt"],
  "permissions": ["layout.prompts.run"]
}
```

```tsx
import { useState } from 'react'
import { Button, GlobalPrompt } from '@studio/ui'

export function RenamePreview() {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('Draft')
  const [error, setError] = useState('')
  return <>
    <Button onClick={() => { setError(''); setOpen(true) }}>{name}</Button>
    {error && <p role="alert">{error}</p>}
    {open && <GlobalPrompt title="Rename draft" confirm="Apply"
      input={{ label: 'Name', placeholder: 'Draft name', value: name }}
      onConfirm={({ value }) => { setOpen(false); setName(value) }}
      onCancel={() => setOpen(false)}
      onError={e => { setOpen(false); setError(e.message) }} />}
  </>
}
```

For the SDK API, call `useExtensionActions()` from `@studio/sdk` at component scope and run `actions.run("layout.show-prompt", options)` on click. The result includes `confirmed`, `value` and `choice`. Cancellation returns confirmed false. Missing permission rejects the request. Confirmation grants no write access. Each plugin can have one pending prompt with a default timeout of 60 seconds. Never send passwords, tokens or protected originals. Inspect the contract with `studio docs action layout.show-prompt --json`.

### Custom forms in nested views

Use your own `layout.overlay` contribution for conditional fields, validation and multi-step editing. Set `surface: "overlay"` and `render: true` in the manifest. Declare an action in `provides` with `kind: "action"`, `runtime: "view"`, `visibility: "private"`, matching `id` and `command`, and object schemas for `input` and `output`.

Call `useOverlayLauncher` in the nested view. In the overlay, use `useOverlayForm` with the same qualified ID. Render `Modal` and `DialogActions` from `@studio/ui` while a request is present. Keep the draft on validation failure. Call `request.submit(result)` on success or `request.cancel()` on cancel or close. Cancellation resolves to `null`. Pass `request.signal` to asynchronous work.

**Saving custom forms**

- **Plugin settings**. Declare `profile` in `exposes.settings` as a `readwrite` string with an empty default. Use `const prefs = usePluginSettings('probe')` and `await prefs.snapshot('profile')` to load the value and revision. Pass the original revision to the overlay and save all fields together with `await prefs.set('profile', JSON.stringify(value), revision)`. These public settings are scoped to the explorer. Other plugins need matching `consumesSettings` declarations. Store only small, non-sensitive values.
- **Explorer files**. The example declares services `list`, `read`, `save` and permissions `read`, `write`. Use `fileSystem(useStudio())`. Create with `files.write(path, text)`. To update, pass the revision from the initial `files.read(path)` as the third argument. Read back the filtered file and check the revision and fields. Do not treat a failed read as an empty file.

Reload on each open. Disable repeat submissions while saving and call `request.submit(result)` only after success. Keep the draft and show errors on read-only, denied or conflicting writes. A timeout cannot undo a committed write.

Private actions need no `consumes` or `layout.prompts.run` in the same plugin. Other plugins cannot call them even with a consumption declaration. The default timeout is 60 seconds. Pass `{ timeout: 300000 }` for longer forms. Handle `VIEW_BUSY`, `VIEW_UNAVAILABLE`, `TIMEOUT` and `ABORTED`. Submission returns data. Writes still require authorization and revision checks. Never pass credentials or protected originals.

The [two-plugin example](examples/plugins/overlay-form) includes the [manifest](examples/plugins/overlay-form/probe/plugin.json) and [both views](examples/plugins/overlay-form/probe/index.tsx).

### Compose capabilities from the eight official plugins

Search by ID in General → Help or expand Developer interfaces below a plugin's settings. The reference for services, actions, events, contexts and settings comes from the installed manifests. CLI discovery works offline.

~~~sh
studio docs service document.list-tasks --json
studio docs action explorer.pick-file --json
studio docs event document.board-changed --json
studio docs context layout.theme --json
studio docs settings files --json
studio docs types --output studio.generated.d.ts
~~~

New projects include official declarations. For an existing plugin, choose a new .d.ts file in its directory and include it in the TypeScript project. Merge these two fields into plugin.json to request task access without general file permissions.

~~~json
{
  "permissions": ["project.tasks.read"],
  "consumes": ["document.list-tasks", "document.board-changed"]
}
~~~

~~~tsx
import { useData, useExtensionEvent, useExtensionServices } from '@studio/sdk'
import { useState } from 'react'

function useTasks(project: string) {
  const services = useExtensionServices()
  const [version, refresh] = useState(0)
  useExtensionEvent('document.board-changed', () => refresh(v => v + 1),
    () => refresh(v => v + 1), { project })
  return useData(async signal => {
    if (!await services.canCall('document.list-tasks', 1)) return []
    const result = await services.call('document.list-tasks',
      { project, completed: false }, { signal, version: 1 })
    return result.tasks
  }, [project, version])
}
~~~

[Project Pulse](examples/plugins/project-pulse) discovers projects with Explorer, reads task counts from Documents, applies built-in masking and Markdown parsing, shows a Dashboard card and sends a Layout notification. Built-in patterns can miss sensitive text.

Read the relevant revision before a write and send expectedRevision. On conflict, reload and reconcile before retrying. Task and node deletion, patch application and project exchange require user interaction in official views. See [runtime contracts](docs/runtime.ax/index.mdx#public-capabilities).

## Develop, publish, and install plugins

[Personal and project plugins](#personal-and-project-plugins) · [Package a plugin](#build-and-package) · [Publish to npm](#publish-to-npm)

This walkthrough builds an editor for `.outline` projects. To use a published plugin, skip to [Install from npm](#install-from-npm). Teams can also share a `.tgz` directly and follow [Test a local package](#test-a-local-package) without publishing it.

### Personal and project plugins

Preview and deploy a private plugin on your machine without an npm account or a public release. Install the Studio CLI from [Quick start](#quick-start). Choose one of the workflows below and run it from the current directory. Creation initializes the selected Studio environment if necessary and refuses to overwrite an existing source folder.

**Personal plugins** can be used across folders. This example keeps the journal source in `~/.studio/plugins/journal/`.

```sh
studio extension create journal --global
npm --prefix ~/.studio/plugins/journal install
studio extension dev journal --global --dry-run
```

Review the source, dependencies, target environment, and file permissions before starting the preview. Edit `index.tsx`, then press `Ctrl+C` to stop. Check the deployment plan before running deploy with `--yes`.

```sh
studio extension dev journal --global --yes
# Ctrl+C
npm --prefix ~/.studio/plugins/journal run typecheck
studio extension deploy journal --global --dry-run
studio extension deploy journal --global --yes
studio . --global
```

**Project plugins** belong to the current directory. These commands put the source in `./.studio/plugins/outline/` and leave the project's `package.json` untouched.

```sh
studio extension create outline --local
npm --prefix ./.studio/plugins/outline install
studio extension dev outline --local --dry-run
```

Start the preview only if you trust the source and build dependencies. Preview uses the selected folder and its granted file permissions, so start with test files.

```sh
studio extension dev outline --local --yes
```

In **Explorer → New file**, select **outline**. Change a button label in the source and save to trigger a rebuild. Press `Ctrl+C` to stop the preview, then check the types and deployment plan from the current directory.

```sh
npm --prefix ./.studio/plugins/outline run typecheck
studio extension deploy outline --local --dry-run
```

After reviewing the plan, deploy and verify the result in a normal Studio session.

```sh
studio extension deploy outline --local --yes
studio extension info outline --local
studio .
```

**How preview and deployment differ**

- `dev` uses a separate port by default. Only that preview instance loads the development build. Compilation errors leave the last working build active. Updates wait for reported edits to be saved or discarded. Remounting resets component state. Stop and review permissions again if permissions or services change.
- `deploy` publishes the build to `~/.studio/store/<digest>/` and updates the selected environment’s lock file. Redeploy to update without a version bump. Preview rollback with `studio extension rollback outline --local --dry-run` and remove `--dry-run` to apply it. Uninstalling keeps the development source.
- Dry runs check manifests, required plugins and entry paths without building. Keep source separate from installed files. For existing source, replace the ID in `dev` or `deploy` with an explicit path such as `studio extension dev ./my-plugin --local --dry-run`. Normal startup never executes development source. By default a project plugin shadows a personal copy with the same ID even when disabled.

### Create and develop

Use Node.js 24 or later and install the Studio CLI from [Quick start](#quick-start). Run these commands in a development directory. You do not need a Studio checkout.

```sh
studio extension create outline --project
cd outline
npm install
```

- In `index.tsx`, use `@studio/sdk` for host operations and `@studio/ui` for the interface.
- In `plugin.json`, declare the plugin ID, slots, services, and permissions. The template uses `project.templates`, `project.types`, and `resource.views` to create and open projects. Keep only the permissions you need.
- To offer another viewer, use a distinct contribution ID and the `alternative` role. See [exclusive slots and type mappings](docs/runtime.ax/index.mdx#exclusive-slots-type-mappings-and-viewer-switching) and run `studio docs ui ViewerSwitcher --json`.
- In `package.json`, set the npm package name and `files`. The example uses the package name `studio-plugin-outline` and plugin ID `outline`. Before distributing it, choose a unique package name you can publish and adjust the names and tarball paths below. Keep the versions in both manifests identical.

See [Project SDK, file operations, and slots](docs/runtime.ax/index.mdx#standalone-project-plugins).

### Build and package

Run these commands in the plugin directory. The build script runs `studio extension build .` to generate `view.js`.

```sh
npm run typecheck
npm run build
studio extension verify .
studio extension pack .
```

Check the dry run for `plugin.json`, `view.js`, and all declared assets. Exclude secrets, test data, and local configuration. The example produces `outline-1.0.0.tgz`.

### Test a local package

From the plugin directory, create a fresh test folder and preview the installation. If someone sent you a tarball, substitute its actual path.

```sh
mkdir ../demo
cd ../demo
studio extension install ../outline/outline-1.0.0.tgz --local --dry-run
```

Review the source, version, and read/write permissions before using `--yes`.

```sh
studio extension install ../outline/outline-1.0.0.tgz --local --yes
studio extension list --local
studio .
```

In **Explorer → New file**, select **outline** and enter a name. Edit, save, and reopen the project to verify the result. After changing the code, rebuild, repack, and reinstall. Press `Ctrl+C` to stop the test server.

### Publish to npm

These steps make your plugin public. Sign in with an npm account that can publish the package, then check the account and preview the release.

```sh
cd ../outline
npm whoami
npm publish ./outline-1.0.0.tgz --access public --dry-run
```

Verify the registry, name, version, and file list before publishing the exact tarball you tested.

```sh
npm publish ./outline-1.0.0.tgz --access public
```

For updates, increment the version in both `package.json` and `plugin.json`, then rebuild, test, and publish the new version.

### Install from npm

In your target folder, substitute the package name and version supplied by the publisher. Run the first command and review the plan before continuing.

```sh
studio extension install studio-plugin-outline@1.0.0 --local --dry-run
studio extension install studio-plugin-outline@1.0.0 --local --yes
studio extension info outline --local
studio .
```

Use the npm package name to install and the plugin ID to inspect, disable, enable, or uninstall. Replace `--local` with `--global` to make the plugin available across folders. See [Manage extensions](#manage-extensions) for updates, rollback, and removal.

## Manage extensions

Settings groups options under General and Extensions. Install extensions through the CLI. Check the environment with `studio doctor`, then use `--global`, `--local`, or `--home` to target the intended environment.

```sh
studio extension list --global
```

The following examples use a fictional package and plugin ID. Substitute a verified package name, version, and ID.

```sh
studio extension install @example/studio-plugin-markdown@1.2.0 --global --dry-run
studio extension install @example/studio-plugin-markdown@1.2.0 --global --yes
studio extension disable markdown --global
studio extension enable markdown --global
studio extension update markdown --global --dry-run
studio extension rollback markdown --global --dry-run
studio extension uninstall markdown --global --dry-run
```


### Eight official plugins

| Plugin | Responsibilities |
| --- | --- |
| Layout `layout` | Navigation, themes, settings, actions, and overlays |
| Welcome `dashboard` | Home cards contributed by plugins |
| Explorer `explorer` | Folder tree, file operations, tabs, recent items, favorites, and project entry points |
| Privacy `privacy` | Field redaction, whole-file encryption, the vault, and AI-assisted review |
| Files `files` | File identification, previews, editing, saving, and built-in mind maps (.mindmap, XMind, FreeMind, OPML, Markdown) |
| Documents `document` | `.ax` projects, project trees, canvases, boards, and project import and export |
| Git `git` | Batch staging, history, commits, pull, push, branches, tags and merges |
| UX `ux` | Independent `.ux` document projects, canvas windows and task boards |

[Default extensions](presets/default.json) can be disabled and removed. A replacement has its own permissions. Package identities cannot be impersonated.

## Plugin security checks

Studio resolves the user home directory to its real path before locating `~/.studio`. The environment directory itself must be a real directory.

Use `studio doctor --security` to inspect installed plugins without starting them. Add `--global` for the global environment or `--json` for machine-readable output. Plain `studio doctor` also includes the report. Check `active` alongside `services`. Services describe what declared host permissions allow, including for disabled plugins.

- `blocked` indicates unverifiable files, invalid entry points, conflicting package identity or inconsistent grants. Check the installation and trusted backup. Even `--yes` cannot override these checks.
- `review` identifies sensitive access, added grants or potential view replacements. Check the publisher and purpose before confirming. `notice` flags pending trust or unavailable history.
- `clear` means these checks found no issue. Local checks cannot prove safety or detect every change to both files and installation records.

Preview with `studio extension install PACKAGE --dry-run` or `studio extension update ID --dry-run`. Compare the proposed grants before using `--yes`. Toolkit and batch updates use the same checks. After an update, the report compares grants with the recorded transaction snapshot when available.

Unchanged updates preserve the previous rollback snapshot. Batch updates skip toolkit members. Preview a toolkit update with `studio extension update ID --dry-run` to see removals. A batch with failures exits with a nonzero status. Rollback verifies saved files and grants without creating local trust. Check `studio doctor --security` after restoring a copied project.

## Updates and removal

Run `studio update --dry-run` from the npm global installation to preview the latest release. Run `studio update` to install it and refresh an existing macOS launcher in its current mode. Save your work and restart running servers and windows.

Use `studio update --all --dry-run` to include global npm extensions and toolkits. Review permissions and toolkit changes before running `studio update --all --yes`. Local builds are skipped. Toolkit members follow their manifest. The program, installed launcher and selected global extensions update in one transaction. Studio stages changes before switching files. A failed check or missing approval cancels the update. A failure during the switch restores the previous files and installation records. If interrupted, run `studio update` again to recover before retrying. Keep the recovery files if restoration fails. Project extensions are updated separately.

Concurrent writers and recovery attempts are refused while the owner or a registered worker is active. After an interruption, run `studio update` using the same global installation. A recovery run only restores an uncommitted update or finishes cleanup for a committed one. If a file has changed or a backup cannot be verified, preserve `~/.studio/.updating/` and the npm staging directory. Resolve the conflict and retry. Do not delete the lock or the backups.

- For a project dependency, run `npm update @yaocoreai/studio`, then check the target environment with `npx studio doctor`.
- Run `npm uninstall -g @yaocoreai/studio` for a global installation or `npm uninstall @yaocoreai/studio` for a project dependency. Removing Studio preserves environments and user files.

## Private plugin storage

Compiled views use `pluginStorage(useStudio(), area)` from `@studio/sdk`. Each plugin has separate `config` preferences, disposable `cache` and durable `data`. Declare `pluginStorage` in `services` and `plugin.storage.read` in `permissions`. Add `plugin.storage.write` for writes and deletion. These grants give no folder file access. The caller supplies neither a plugin ID nor a filesystem path.

The default base is `~/.studio/plugin-storage/`. Set `STUDIO_PLUGIN_STORAGE_DIR` before startup or override individual areas with `STUDIO_PLUGIN_CONFIG_DIR`, `STUDIO_PLUGIN_CACHE_DIR` and `STUDIO_PLUGIN_DATA_DIR`. Use an existing absolute directory outside the folder and user environment, without symlinks. Studio manages `.studio-plugin-storage/<area>/` beneath each custom base. Restart after changes. Existing records are not moved automatically. See `studio docs sdk pluginStorage --json`.

## Resource viewers

Word uses docx-preview in a sandboxed frame. Excel uses SheetJS in a worker with virtual rows and columns. Model services and ONLYOFFICE can use local or remote HTTP(S) addresses. Prefer HTTPS and verify each destination.

Open the [file preview samples](examples/format-preview/README.md) to compare nine groups of media, documents and source files.

Explore the plugin examples for [nested forms](examples/plugins/overlay-form), [Project Pulse](examples/plugins/project-pulse) and [local Shopify theme previews](examples/plugins/shopify).

DOCX, PPTX and XLSX previews run locally by default. In Settings → Extensions → Files, optionally save a trusted ONLYOFFICE Docs 10.0+ service URL such as `https://office.example.com`. Enter the optional JWT secret and select **Test connection** to verify a sample DOCX converts to PDF without saving. Saving a secret requires vault authorization. The Files plugin stores ciphertext bound to this endpoint and requests decryption when signing. With no saved key, the server can use `STUDIO_ONLYOFFICE_JWT_SECRET`. To disable, remove any saved secret, clear the address and save. Confirm each full-file transfer separately. The conversion service may retain copies. Studio uploads directly to `/converter/from-file` and receives the PDF in the same response. Conversion opens no listening port. If the service lacks this endpoint, local preview remains available.

A resolved `project.types` contribution defaults to `presentation: "package"`. Explorer shows one resource and Quick Open includes the project. Search skips its contents. Use `"folder"` for expandable projects with searchable children. Both retain `dir: true`. Open as folder changes only the current tab. Unrecognized directories remain browsable subject to file service permissions.

Explorer contributes a basic text editor and folder browser to `resource.views`. Limit `condition` to `item.dir` for a general viewer. Use `match.dir` and `match.extensions` for specific suffixes. A temporary choice takes precedence over a suffix preference, automatic suffix match, general preference and automatic general match, in that order. Role and order apply within each scope. Space uses `fallback`. Set All files and All folders independently under Settings → General → Type mappings.

## Development and testing

Read [AGENTS.md](AGENTS.md) before making changes. Run these commands from the Studio repository root.

```sh
npm ci
npm run dev
```

With no target, the macOS app and `studio app start` restore the last writable folder reached by an authenticated app session. Missing or invalid folders open an empty window. Explicit files, folders and URIs take precedence. Single files, read-only visits, ordinary browser tabs and terminal launches alone do not replace the saved path. Bare `studio` still opens an empty window. Use `studio .` for the current directory.

The npm CLI and signed app share local discovery and recent folders. Compatible instances can reuse the same path and access mode. Explicit ports, custom environments and development previews bypass automatic matching. Signed products retain separate runtime environments. A switch uses a one-time ticket and transfers no privacy grants. Unused app servers retire about 15 seconds after switching away or after 30 minutes of ordinary inactivity. Terminal servers remain under terminal control. Use `studio app status` to inspect paths, ports and origins.

The macOS launcher uses the installed window or browser mode for files, folders and confirmed links. `studio app start --window -w PATH` accepts a file or folder. External `studio://` links require confirmation and open read-only without project settings. After building, maintainers can run `npm run test:mac` in a logged-in macOS GUI session with Chrome, Xcode command line tools and Accessibility permission. LaunchServices targets temporary apps without changing default associations.

Development and npm installations use compiled extension artifacts. Run `npm run verify` for type checks, integration tests and browser tests. After a build, `npm run test:startup` checks cold and cached development launches, the installed npm command and a signed product with isolated test data. To use an existing test folder, run `npm run dev -- -w ./studio-debug --no-open -p 5287`. The first launch or a cache miss triggers a full build. Views and styles support hot updates. Unlock the vault again after a server restart.

The framework exposes a single root slot, `shell.root`. The layout supplies page and action slots. Plugins work together through the SDK, slots, commands, and services. Background services and the CLI remain available without a layout.

| Topic | Resources |
| --- | --- |
| Features, format limits, and acceptance scenarios | [Feature guide](docs/features.ax/index.mdx) |
| Plugin isolation, file filters, services, and extension protocols | [Runtime guide](docs/runtime.ax/index.mdx) |
| CLI, environment selection, and AI discovery | [CLI entry point](packages/cli/main.mjs), [environment management](packages/services/environment.mjs), [project instructions](packages/services/skill-guide.mjs) |
| Plugin development | [Plugin development handbook](docs/plugin-development.ax/index.mdx), [Official plugins](plugins/), [SDK](packages/sdk/), [shared UI](packages/ui/), [CLI guides](packages/cli/guides/) |

Test with a temporary HOME, folder, browser profile, and fictional data. Run the checks in order.

```sh
npm run typecheck
npm test
```

Run `npm run test:architecture` to check architectural boundaries. Open the component gallery under **Settings → Appearance** to check themes, narrow screens, keyboard navigation, and accessibility manually.

## Plugin authorization and encryption

Compiled views call the privacy provider through the registry. Use `useAuthorization()` for grants, `useEncryption()` for the installation's own data, `useSecrets()` for credentials and `usePrivacy()` for built-in checks, masking and protection dialogs. Store only ciphertext in ordinary plugin storage for protected data. Moving storage does not move vault keys or secrets. Uninstall retains encrypted data. Losing the vault makes ciphertext unrecoverable.

Approve each HTTPS transfer base separately. A transfer grant allows JSON POST and binary PUT for 15 minutes without your API token. A bearer grant allows JSON reads, writes and deletes. Check the plugin and destination before granting access.

## Independent extensions and distributions

Run `studio extension create vendor --standalone` for the two manifests. Add `--ui` for a root layout, public declarations and development dependencies. Static packages support `studio extension build vendor`, `studio extension verify vendor` and `studio extension pack vendor` without installing dependencies. Install dependencies inside the extension before building a view. List relative source directories in the extensions array of distribution.json. Run `studio distribution dev distribution.json` in a temporary sandbox. From the source tree, `npm run build:core` generates a standalone kit with studio-core/README.md. Verify signed releases using an independent trusted public key. Signed releases open without a directory by default. Use `-w DIR` to open a folder, `--readonly` to limit writes and `--uri studio://vendor/add` to target a view with acceptsUri. Product state is scoped to the signer and product ID.

Use `studio extension resolve TARGET --json` for discovery. Set skill to skill/SKILL.md and list linked guides in resources. With the extension enabled, read `studio extension skill vendor` or `studio extension skill vendor/theme.md` on demand. Keep guide bodies out of project instructions.

Use `studio file read studio://file/absolute/path` in a running instance. For write, pipe text to stdin and supply the current local file version with `--revision`. Core owns studio://file and enforces scope and filtering even with no extensions. Isolated services declare protocol, resourceOperation, input, output and expose in provides. Invoke exposed services through `studio extension call vendor query --stdin` or `studio mcp`. MCP offers studio.discover, studio.skill and studio.call.

Declare `tree: true` on a project.types contribution with a list operation to host a project branch. Views with the resource service and read grant call `useResources().list({project: path})` for the first level and use node URIs for descendants. A view declaring acceptsUri can call `useResources().initialUri()` for its launch address.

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

### Runnable documents

An `.ax` project is a **directory**. Its entry is `index.mdx` or an in-project MDX path declared in `index.json` under `project.entry`. A project without `index.json` opens its entry in a temporary window without writing to disk. JavaScript and TypeScript files are dependencies, never project entries.

Install browser packages in the project, for example with `npm install three`. Open the project folder in Studio. An MDX document can use `import { REVISION } from 'three'` and render `{REVISION}`. The same imports work in fences marked `js live`, `ts live`, `jsx live` or `tsx live`. Ordinary fences display source. Each live block has its own DOM. Only preview trusted documents.

The Documents extension bundles project modules for the browser with esbuild. It resolves relative files, npm exports, CSS, JSON, static asset imports such as `./model.glb?url`, and literal `new URL('./texture.png', import.meta.url)` references. Use matching React and React DOM versions (18 or newer) or the bundled runtime. Save a source dependency to refresh the preview. After installing a missing package, choose Retry. Single MDX files can import sibling modules.

### Independent distribution builds

Use the same `studio distribution build distribution.json --sign-key /path/to/private.pem` for any vendor. The default build emits its composition at `dist/distribution.json` with precompiled views (`studio.compiled`, `studio.chunks`) and staged services (`serverRoot`). Use source directories for a custom composition. Only sign reviewed inputs. Server entries run with process privileges.

Run npm ci per extension with its lockfile on the target platform. The builder copies installed dependencies and available optional dependencies into each server's private node_modules, including nested versions. Use devDependencies for build tools and dependencies for runtime compilers. List extra server assets in studio.serverFiles as relative file paths. Missing required packages or linked inputs fail the build. Project imports such as three resolve from the document project. Core ships neither the MDX compiler nor Three.js.

### Building a product from source extensions

Each extension is a standalone npm project with its own lockfile. Set package.json studio.type to plugin and studio.manifest to plugin.json. Use the same source builder for every publisher. The optional studio.registration flag derives slots from the default export of the view entry, enables split chunks and translation of known UI literals, and expands capabilities.mjs during a trusted build. Install TypeScript and esbuild locally. To generate scoped utilities set studio.styles to a relative folder such as src and install tailwindcss and @tailwindcss/cli 4 as development dependencies.

Use @studio/sdk/server for publisher server modules. Start a signed product with its verified runtime CLI. The -w target may be a file or directory. Use --uri with a studio:// address for external requests. A single file sets the base directory to its parent. Select a running instance with -p PORT for extension list, info, resolve and skill. A product member can be disabled, enabled or uninstalled by the same instance using -p PORT. Signed members keep their original bytes and record removal in the publisher profile. Re-enable to restore them. Use --safe-mode with --public-key on the packaged runtime to check its verifier and add restore for terminal recovery.

Run the isolated release check with `npm run test:distribution -- /absolute/path/core.tgz --browser`. It removes temporary extension sources before exercising Three.js in the signed runtime.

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


Call `projectFiles(studio, item.path).list('', signal, { metadata: true })` for optional regular file fields `size` (bytes), `modified` and `created` (Unix milliseconds) in one listing. This requires the `read` permission and `list` service without exposing the workbench root. The default listing omits these fields, as do directories, protected entries and links. Creation time may be unavailable. Use file revisions for writes.


Choose D at the first interactive folder prompt, or enable Trust local development in the workbench guide preview. Y enables the guide alone. Workbench settings also support project services alone and explicit parent directory grants. Local builds run with your OS privileges. Trust only reviewed locations. A folder decision overrides inherited trust. Native, global and third-party packages still need review. Trust does not unlock private data.

A distribution server may expose a project service to CLI and MCP with a required relative project field and read or write effect. The host verifies active ownership, project authorization, schemas and read-only mode. Without a grant, only explicit confirmOnce operations can request a single retry. Resource views may set `data-studio-check` to pending, ready or failed after loading their own data. A visible view alone does not verify behavior. A read-only `verify-resource` service can add diagnostics on explicit verification.

On PROJECT_CONFIRMATION_REQUIRED describe the exact project operation and ask in the current conversation. Only after approval repeat the same CLI call with --yes or MCP call with confirmed=true within two minutes. A changed request needs a new decision. This only acknowledges ordinary project data operations. Never use it to approve code execution.

Plugin views can use `useQuery`, `useViewLifecycle` and `useExtensionEvents` from `@studio/sdk`. Run `studio docs sdk` for signatures and examples.
