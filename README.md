# Studio

**English** · [Simplified Chinese](README-zh.md)

**A local knowledge base and extensible workbench for working with AI.**

Use Studio in the browser in Codex, Claude, WorkBuddy, or Doubao. It brings interactive documents, an infinite canvas, task boards, file management, redaction, encryption, and plugins together in one place.

Turn an existing folder into a personal knowledge base. For taking notes, writing documents, and organizing project materials, Studio offers a local alternative to Feishu Docs, Notion, Obsidian, and Yuque.

Redact sensitive details before asking AI to work with your files. You can review, edit, and debug the results in Studio, then package useful tools and workflows as plugins for other projects and users.

> **Keep your knowledge local, stay in control of your privacy, and work with AI.**

[Quick start](#quick-start) · [Workspaces and environments](#workspaces-and-environments) · [Project skills](#project-skills) · [Develop plugins](#develop-publish-and-install-plugins) · [Manage extensions](#manage-extensions) · [Updates and removal](#updates-and-removal) · [Development and testing](#development-and-testing)

## Why Studio

- **Local files** — Open existing folders directly without moving your files to the cloud.
- **Privacy** — Redact individual fields, encrypt entire files, and temporarily view originals while AI works with redacted data.
- **Knowledge management** — Organize Markdown notes, interactive documents, and supporting files in folders.
- **Infinite canvas** — Arrange documents, images, references, and interactive content side by side.
- **Task boards** — Track progress and link tasks to the files you need.
- **Debugging** — Inspect, edit, preview, and debug AI-generated work in the same workspace.
- **Extensions** — [Package tools as plugins](#manage-extensions) to reuse them across projects and share them with others.

For example, before asking AI to extract requirements from a customer interview, choose **Privacy → Redact fields** in the file menu. Check names, contact details, and context that could identify the speaker. Share the redacted transcript with AI, compare the proposed solution with the interview on the canvas, and put follow-up tasks on the board.

Automatic detection can miss sensitive information. Creating a vault leaves existing plaintext files unchanged. Review what you are about to send. See the [privacy guide](docs/features.ai/index.mdx#privacy).

Press Space on a focused file in Workspace to preview it. Use the arrow keys to step through the folder. Open the tab bar’s three-dot menu to choose **Tab mode** (default), **Difference mode** or **Canvas mode**. Compare two open files using their saved versions, or arrange all open ordinary files on one canvas and edit them there.

In Markdown, MDX and HTML previews, use `#section` to jump within a page or `./guide.md#section` to follow a relative link. Confirming opens a Workspace tab. Inside an interactive document, files within the project open on its canvas. Existing windows are brought into view.

## Quick start

Install Node.js 24 or later. Run these commands in a terminal, replacing the example path with an existing project directory.

```sh
npm install -g @yaocoreai/studio
cd "/path/to/my-project"
studio
```

On macOS, Windows and Linux (x64 or arm64), npm installs the prebuilt encrypted database driver with Studio. No separate database, Python or compiler is required. Media review uses browser codecs. Optional AI review requires a user-selected model endpoint. For remote services, prefer HTTPS and confirm the destination before sending data.

Studio prints the workspace, environment path, and local URL, then opens your browser. Press `Ctrl+C` to stop the server started in that terminal.

On the first writable launch, Studio initializes `~/.studio/` if the project has no `.studio/` directory. A normal launch leaves the project’s `package.json` untouched and does not create `.studio/`, `.agents/`, or `AGENTS.md` in the project.

On macOS, optionally install `~/Applications/Studio.app`. Run the install command again to change modes.

- `studio app install` opens the default browser, like `studio app install --browser`.
- `studio app install --window` uses a standalone system WebKit window with temporary website data. Use the Studio menu to copy the workspace URL or open it in a browser.
- Choose a writable default workspace on first launch and again if it becomes unavailable. Canceling leaves the folder untouched. Install with `-w "/path/to/project"` to set it in advance. Preferences live in `~/.studio/app/workspaces.json`.
- Running `studio` registers a live terminal workspace and keeps the app on its current folder. A connected app suppresses browser launch. Without an app, use `--no-open` to skip opening a browser. Click the sidebar folder name to switch after saving edits. Confirm the star action to change the next startup folder.
- Copy a live card URL or use `studio app status`. Open it in the Codex browser on this Mac to access that folder independently while its server runs. The link carries no app management privileges. Each page keeps its own drafts. Saves check file versions.
- `studio app uninstall` removes only the launcher. Reinstall after moving Studio or Node.js.

| Task | Command |
| --- | --- |
| Open another folder | `studio -w "/path/to/another-project"` |
| Browse in read-only mode | `studio --readonly` |
| Choose a port and open the browser yourself | `studio -p 5287 --no-open` |
| Inspect the workspace, environment, and extensions | `studio doctor` |
| Check the version or get help | `studio --version`, `studio --help` |

To pin Studio as a development dependency in an existing npm project, run `npm install -D @yaocoreai/studio`, then `npx studio`. The project dependency determines the program version. The workspace and environment rules below still apply.

### Show files in a running workbench

Run `studio status --json` and `studio open --json "docs/report.md" "images/"` from the workspace root. Use `-w DIR` to specify the root and `-p PORT` to select among instances. Add `--start` to allow launching a missing server or browser. The last valid path becomes active. Acknowledgements confirm tabs, not preview rendering. After upgrading, sync the selected environment and restart the server to load the new commands and the [workbench skill](skills/official/studio-workbench/SKILL.md). For connected projects, select it in Settings or run `studio skill select studio-workbench` and verify with `studio skill active --json`.

### Interface language

Studio includes English (default), Simplified Chinese, Japanese, 한국어 and Deutsch. Switch languages under **Settings → Appearance → Language** without installing any language packs.

Studio stores your preference in the `language` field of `~/.studio/config.json`. It applies across restarts, workspaces, and local environments. Changes in read-only mode or without permission to write user preferences last only until the server stops. Switching languages leaves document contents, filenames, and project data intact.

## Workspaces and environments

The **workspace** is the folder you open. Studio uses the current directory unless you specify an existing folder as a positional argument or with `-w`. Use only one of these forms. Studio does not search parent directories for a workspace or switch environments when you browse subfolders.

An **environment** stores plugins, skills, preferences, and workspace state. In this table, `./` represents the selected workspace root.

| Launch command | Environment for settings and state | Plugin and skill sources |
| --- | --- | --- |
| `studio` without `./.studio/` | `~/.studio/` | Global |
| `studio` with `./.studio/` | `./.studio/` | Local first, with missing extensions supplied globally |
| `studio --global` | `~/.studio/` | Global only |
| `studio --local` | `./.studio/`, created if needed in writable mode | Local only |
| `studio --home "/path/to/environment"` | Specified directory | Specified environment only |

The three environment flags are mutually exclusive and apply to the current command. The local `./.studio/` must be a real directory. A symlink to the global environment is unsupported. When Studio combines environments, a local extension takes precedence over a global copy of the same type and ID, even if the local copy is disabled or awaiting approval.

For example, projects A and B without local environments share global extension settings but keep separate tabs and recent files. After running `studio --local` in A, the next plain `studio` launch in A follows the second row above.

| Path within an environment | Contents |
| --- | --- |
| `plugins/`, `skills/` | Plugin and skill files |
| `extensions.lock.json` | Extension sources, versions, enabled states, and file baselines |
| `config.json` | Shared environment preferences |
| `workspaces/<id>/state.json` | Interface state for one workspace |
| `AGENTS.md` | Studio instructions for this environment |

**The vault is independent of the environment.** Each system user has one vault at `~/.studio/privacy/vault/`. The server manages keys for new vaults in `~/.studio/keys/`. Unlock sessions are separate for each workspace. Unlocking the vault does not grant decryption rights to AI, skills, or third-party plugins. See [files and privacy](docs/features.ai/index.mdx#privacy).

## Project skills

### Connect a project

Open **Settings → Skills**, select a skill, and click **Enable project skills**. Check the path in the dialog. When you confirm, Studio creates `AGENTS.md` in the workspace root or appends instructions to the existing file without replacing its contents. Canceling leaves the file untouched.

Alternatively, run these commands in the project directory. The first previews the change and the second applies it.

```sh
studio init --dry-run
studio init
```

After selecting Interactive documents, the managed block looks like this.

```markdown
<!-- studio:begin -->
Skill index. Run the corresponding command only when the task matches.
- **Interactive documents** · `studio skill show studio-document` · Create and edit Studio .ai projects, canvases and boards.
<!-- studio:end -->
```

Connecting a project requires no local environment and leaves global skill switches unchanged. Each external AI tool determines how it discovers and follows instructions.

### Why a skill appears disabled

Studio checks only the workspace root’s `AGENTS.md`. The environment instructions in `~/.studio/AGENTS.md` or `./.studio/AGENTS.md` cannot take its place.

| Project file | Result in Settings |
| --- | --- |
| Missing file or no markers | All skills appear disabled. You can connect the project manually. |
| Exactly one pair of markers in the correct order | Skills follow project selection, environment settings, integrity checks, and trust status. Reconnecting does not duplicate the block. |
| Missing, reversed, or duplicate markers | All skills appear disabled until you repair the markers. |
| Unreadable file or link | Skills remain disabled. Studio will not follow links to write instructions. |

In **Settings → Skills**, select a skill to read its instructions. Studio looks for `SKILL.<locale>.md`, then the English `SKILL.md`. Simplified Chinese uses `SKILL.zh.md`. Include translated files and their linked resources when packaging a skill.

The [default skill preset](presets/skills.json) enables Interactive documents and Workbench operations. Plugin development and Skill development are off by default. After connecting the project, select skills for that project in Settings. Check the active list with `studio skill active --json` and read the selected workbench instructions with `studio skill show studio-workbench`.

To disconnect only this project, remove the complete Studio block from the project file, keep the other instructions, and refresh Studio. In read-only mode, Settings cannot write instructions or change skill switches.

### Select skills for this workspace

Settings lists visible global and project extensions together under **Skills** or **Plugins**. Details show type, distribution and installation scope (Global, Project or Custom). Built-ins are **Official**, installed packages including local .tgz files are **Community**, and builds previewed with `plugin dev` or deployed with `plugin deploy` are **Self-maintained**. Labels describe installation and grant no trust. In the default merged view, a project extension with the same type and ID takes precedence even when disabled or awaiting approval. Only one entry appears, with the overridden global version in its details.

Open a skill under **Settings → Skills** to read it before enabling it. If needed, click **Enable project skills**, verify the path and confirm. Toggle **Enable in this project** on the same page. Plugin switches affect the owning environment. Official plugins stay enabled. New projects select nothing. Environment-level `skill enable/disable` controls availability. Project `select/unselect` updates `.studio/skills.json` and the managed index in `AGENTS.md`. A directory containing just this file leaves default plugin sources unchanged. Selections bind to a source and never grant trust. Use the same explicit environment options in the CLI and workbench.

```sh
studio skill active --json
studio skill select studio-document --dry-run
studio skill select studio-document
studio skill show studio-document
studio skill unselect studio-document
# With --global, --local or --home, unselect only clears a matching source.
```

Match tasks against names and descriptions in the root `AGENTS.md`. Run `studio skill show <id>` only for a match. Descriptions are limited to 120 characters. Use public, non-sensitive metadata. The index omits skill bodies, installation paths and plugin catalogs. Keep `studio skill active --json` for diagnostics.

Selection, deselection, enabling, disabling, updates, rollback and uninstall refresh the active index in the current workspace. An empty selection keeps the markers. Keep personal instructions outside the managed block. Global changes never scan other workspaces. Other connected projects refresh their existing index on the next writable launch without another `studio init`. Unconnected projects, read-only sessions, dry runs and plugin previews skip this write. Unchanged indexes keep their timestamps. Uninstall removes the index entry and preserves the project selection. Use matching environment flags for refresh and retrieval.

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
studio plugin keybindings workspace --json
studio docs sdk useKeybinding --json
studio docs ui QuickList --json
```

## Help and developer interfaces

Open **Settings → General → Help** to browse Guide, Framework, Plugins and Skills offline. Search across sections and copy snippets. Expand **Developer interfaces** at the bottom of a plugin’s settings to inspect declarations and status. Studio generates SDK and UI references from shipped TypeScript declarations and discovers plugin interfaces from manifests.

```sh
studio docs sdk usePluginSettings --json
studio docs ui Button --json
studio docs slots
studio plugin interfaces workspace --json
studio plugin services files
studio plugin commands workspace
studio plugin settings outline
```

The last query assumes the outline example is installed. Providers document extension points in `exposes.slots` and render a `Slot`. Contributors register `contributes.slots`. Request host operations in `services` and publish cross-plugin services in `provides`. The following caller manifest fragment and hook illustrate discovery and access. Handle unavailable providers, denied access and invalid arguments.

```json
{
  "consumes": ["workspace.validate-name"],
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
    checkName: (name: string) => services.call('workspace.validate-name', name),
    readTitleFlag: () => prefs.get('showTitle')
  }
}
```

Public settings are workspace-scoped. The scaffold uses `showTitle` to show the project title. Cross-plugin writes also require `outline.showTitle:write`. Never expose keys, protected text or temporary grants. See the [public contract](docs/runtime.ai/index.mdx#public-interface-catalog).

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

- **Plugin settings**. Declare `profile` in `exposes.settings` as a `readwrite` string with an empty default. Use `const prefs = usePluginSettings('probe')` and `await prefs.snapshot('profile')` to load the value and revision. Pass the original revision to the overlay and save all fields together with `await prefs.set('profile', JSON.stringify(value), revision)`. These public settings are scoped to the workspace. Other plugins need matching `consumesSettings` declarations. Store only small, non-sensitive values.
- **Workspace files**. The example declares services `list`, `read`, `save` and permissions `read`, `write`. Use `workspaceFiles(useStudio())`. Create with `files.write(path, text)`. To update, pass the revision from the initial `files.read(path)` as the third argument. Read back the filtered file and check the revision and fields. Do not treat a failed read as an empty file.

Reload on each open. Disable repeat submissions while saving and call `request.submit(result)` only after success. Keep the draft and show errors on read-only, denied or conflicting writes. A timeout cannot undo a committed write.

Private actions need no `consumes` or `layout.prompts.run` in the same plugin. Other plugins cannot call them even with a consumption declaration. The default timeout is 60 seconds. Pass `{ timeout: 300000 }` for longer forms. Handle `VIEW_BUSY`, `VIEW_UNAVAILABLE`, `TIMEOUT` and `ABORTED`. Submission returns data. Writes still require authorization and revision checks. Never pass credentials or protected originals.

The [two-plugin example](examples/overlay-form) includes the [manifest](examples/overlay-form/probe/plugin.json) and [both views](examples/overlay-form/probe/index.tsx).

### Compose capabilities from the six official plugins

Search by ID in General → Help or expand Developer interfaces below a plugin's settings. The reference for services, actions, events, contexts and settings comes from the installed manifests. CLI discovery works offline.

~~~sh
studio docs service interactive-document.list-tasks --json
studio docs action workspace.pick-file --json
studio docs event interactive-document.board-changed --json
studio docs context layout.theme --json
studio plugin settings files --json
studio docs types --output studio.generated.d.ts
~~~

New projects include official declarations. For an existing plugin, choose a new .d.ts file in its directory and include it in the TypeScript project. Merge these two fields into plugin.json to request task access without general file permissions.

~~~json
{
  "permissions": ["project.tasks.read"],
  "consumes": ["interactive-document.list-tasks", "interactive-document.board-changed"]
}
~~~

~~~tsx
import { useData, useExtensionEvent, useExtensionServices } from '@studio/sdk'
import { useState } from 'react'

function useTasks(project: string) {
  const services = useExtensionServices()
  const [version, refresh] = useState(0)
  useExtensionEvent('interactive-document.board-changed', () => refresh(v => v + 1),
    () => refresh(v => v + 1), { project })
  return useData(async signal => {
    if (!await services.canCall('interactive-document.list-tasks', 1)) return []
    const result = await services.call('interactive-document.list-tasks',
      { project, completed: false }, { signal, version: 1 })
    return result.tasks
  }, [project, version])
}
~~~

[Project Pulse](examples/project-pulse) discovers projects with Workspace, reads task counts from Documents, applies built-in masking and Markdown parsing, shows a Dashboard card and sends a Layout notification. Built-in patterns can miss sensitive text.

Read the relevant revision before a write and send expectedRevision. On conflict, reload and reconcile before retrying. Task and node deletion, patch application and project exchange require user interaction in official views. See [runtime contracts](docs/runtime.ai/index.mdx#public-capabilities).

## Develop, publish, and install plugins

[Personal and project plugins](#personal-and-project-plugins) · [Package a plugin](#build-and-package) · [Publish to npm](#publish-to-npm)

This walkthrough builds an editor for `.outline` projects. To use a published plugin, skip to [Install from npm](#install-from-npm). Teams can also share a `.tgz` directly and follow [Test a local package](#test-a-local-package) without publishing it.

### Personal and project plugins

Preview and deploy a private plugin on your machine without an npm account or a public release. Install the Studio CLI from [Quick start](#quick-start). Choose one of the workflows below and run it from the workspace root. Creation initializes the selected Studio environment if necessary and refuses to overwrite an existing source folder.

**Personal plugins** can be used across workspaces. This example keeps the journal source in `~/.studio/development/plugins/journal/`.

```sh
studio plugin create journal --global
npm --prefix ~/.studio/development/plugins/journal install
studio plugin dev journal --global --dry-run
```

Review the source, dependencies, target environment, and file permissions before starting the preview. Edit `index.tsx`, then press `Ctrl+C` to stop. Check the deployment plan before running deploy with `--yes`.

```sh
studio plugin dev journal --global --yes
# Ctrl+C
npm --prefix ~/.studio/development/plugins/journal run typecheck
studio plugin deploy journal --global --dry-run
studio plugin deploy journal --global --yes
studio --global
```

**Project plugins** belong to the current workspace. These commands put the source in `./.studio/development/plugins/outline/` and leave the project's `package.json` untouched.

```sh
studio plugin create outline --local
npm --prefix ./.studio/development/plugins/outline install
studio plugin dev outline --local --dry-run
```

Start the preview only if you trust the source and build dependencies. Preview uses the selected workspace and its granted file permissions, so start with test files.

```sh
studio plugin dev outline --local --yes
```

In **Workspace → New file**, select **outline**. Change a button label in the source and save to trigger a rebuild. Press `Ctrl+C` to stop the preview, then check the types and deployment plan from the workspace root.

```sh
npm --prefix ./.studio/development/plugins/outline run typecheck
studio plugin deploy outline --local --dry-run
```

After reviewing the plan, deploy and verify the result in a normal Studio session.

```sh
studio plugin deploy outline --local --yes
studio plugin info outline --local
studio --local
```

**How preview and deployment differ**

- `dev` uses a separate port by default. Only that preview instance loads the development build. Compilation errors leave the last working build active. Updates wait for reported edits to be saved or discarded. Remounting resets component state. Stop and review permissions again if permissions or services change.
- `deploy` rebuilds and installs into `plugins/<id>/` in the selected environment. Redeploy to update without a version bump. Preview rollback with `studio plugin rollback outline --local --dry-run` and remove `--dry-run` to apply it. Uninstalling keeps the development source.
- Dry runs check manifests, required plugins and entry paths without building. Keep source separate from installed files. For existing source, replace the ID in `dev` or `deploy` with an explicit path such as `studio plugin dev ./my-plugin --local --dry-run`. Normal startup never executes development source. By default a project plugin shadows a personal copy with the same ID even when disabled.

### Create and develop

Use Node.js 24 or later and install the Studio CLI from [Quick start](#quick-start). Run these commands in a development directory. You do not need a Studio checkout.

```sh
studio plugin create outline
cd outline
npm install
```

- In `index.tsx`, use `@studio/sdk` for host operations and `@studio/ui` for the interface.
- In `plugin.json`, declare the plugin ID, slots, services, and permissions. The template uses `project.templates`, `project.types`, and `resource.views` to create and open projects. Keep only the permissions you need.
- To offer another viewer, use a distinct contribution ID and the `alternative` role. See [exclusive slots and type mappings](docs/runtime.ai/index.mdx#exclusive-slots-type-mappings-and-viewer-switching) and run `studio docs ui ViewerSwitcher --json`.
- In `package.json`, set the npm package name and `files`. The example uses the package name `studio-plugin-outline` and plugin ID `outline`. Before distributing it, choose a unique package name you can publish and adjust the names and tarball paths below. Keep the versions in both manifests identical.

See [Project SDK, file operations, and slots](docs/runtime.ai/index.mdx#standalone-project-plugins).

### Build and package

Run these commands in the plugin directory. The build script runs `studio plugin build` to generate `view.js`.

```sh
npm run typecheck
npm run build
npm pack --dry-run
npm pack
```

Check the dry run for `plugin.json`, `view.js`, and all declared assets. Exclude secrets, test data, and local configuration. The example produces `studio-plugin-outline-1.0.0.tgz`.

### Test a local package

From the plugin directory, create a fresh test workspace and preview the installation. If someone sent you a tarball, substitute its actual path.

```sh
mkdir ../demo
cd ../demo
studio plugin install ../outline/studio-plugin-outline-1.0.0.tgz --local --dry-run
```

Review the source, version, and read/write permissions before using `--yes`.

```sh
studio plugin install ../outline/studio-plugin-outline-1.0.0.tgz --local --yes
studio plugin list --local
studio --local
```

In **Workspace → New file**, select **outline** and enter a name. Edit, save, and reopen the project to verify the result. After changing the code, rebuild, repack, and reinstall. Press `Ctrl+C` to stop the test server.

### Publish to npm

These steps make your plugin public. Sign in with an npm account that can publish the package, then check the account and preview the release.

```sh
cd ../outline
npm whoami
npm publish ./studio-plugin-outline-1.0.0.tgz --access public --dry-run
```

Verify the registry, name, version, and file list before publishing the exact tarball you tested.

```sh
npm publish ./studio-plugin-outline-1.0.0.tgz --access public
```

For updates, increment the version in both `package.json` and `plugin.json`, then rebuild, test, and publish the new version.

### Install from npm

In your target workspace, substitute the package name and version supplied by the publisher. Run the first command and review the plan before continuing.

```sh
studio plugin install studio-plugin-outline@1.0.0 --local --dry-run
studio plugin install studio-plugin-outline@1.0.0 --local --yes
studio plugin info outline --local
studio --local
```

Use the npm package name to install and the plugin ID to inspect, disable, enable, or uninstall. Replace `--local` with `--global` to make the plugin available across workspaces. See [Manage extensions](#manage-extensions) for updates, rollback, and removal.

## Manage extensions

Settings groups options under General, Skills, and Plugins. Install extensions through the CLI. Check the environment with `studio doctor`, then use `--global`, `--local`, or `--home` to target the intended environment.

```sh
studio plugin list --global
studio skill list --global
studio skill info studio-document --global
studio toolkit list --global
```

The following examples use a fictional package and plugin ID. Substitute a verified package name, version, and ID.

```sh
studio plugin install @example/studio-plugin-markdown@1.2.0 --global --dry-run
studio plugin install @example/studio-plugin-markdown@1.2.0 --global --yes
studio plugin disable markdown --global
studio plugin enable markdown --global
studio plugin update markdown --global --dry-run
studio plugin rollback markdown --global --dry-run
studio plugin uninstall markdown --global --dry-run
```

Use `studio skill install` for a standalone skill. Installing a skill does not write AI instructions to the project. A toolkit can include plugins and skills. Manage its members through the toolkit.

### Six official plugins

| Plugin | Responsibilities |
| --- | --- |
| Layout `layout` | Navigation, themes, settings, actions, and overlays |
| Welcome `dashboard` | Home cards contributed by plugins |
| Space `workspace` | Folder tree, file operations, tabs, recent items, favorites, and project entry points |
| Privacy `privacy` | Field redaction, whole-file encryption, the vault, and AI-assisted review |
| Files `files` | File identification, previews, editing, saving, and built-in mind maps (.mindmap, XMind, FreeMind, OPML, Markdown) |
| Documents `interactive-document` | `.ai` projects, project trees, canvases, boards, and project import and export |

[Official plugins](presets/default.json) cannot be disabled, uninstalled, or overwritten by packages with the same ID. Third-party plugins can replace ordinary views through public slots. Disabling or uninstalling the replacement restores the official view. Replacement views do not inherit official permissions.

## Plugin security checks

Studio resolves the user home directory to its real path before locating `~/.studio`. The environment directory itself must be a real directory.

Use `studio doctor --security` to inspect installed plugins without starting them. Add `--global` for the global environment or `--json` for machine-readable output. Plain `studio doctor` also includes the report. Check `active` alongside `services`. Services describe what declared host permissions allow, including for disabled plugins.

- `blocked` indicates unverifiable files, invalid entry points, conflicting package identity or inconsistent grants. Check the installation and trusted backup. Even `--yes` cannot override these checks.
- `review` identifies sensitive access, added grants or potential view replacements. Check the publisher and purpose before confirming. `notice` flags pending trust or unavailable history.
- `clear` means these checks found no issue. Local checks cannot prove safety or detect every change to both files and installation records.

Preview with `studio plugin install PACKAGE --dry-run` or `studio plugin update ID --dry-run`. Compare the proposed grants before using `--yes`. Toolkit and batch updates use the same checks. After an update, the report compares grants with the recorded transaction snapshot when available.

Unchanged updates preserve the previous rollback snapshot. Batch updates skip toolkit members. Preview a toolkit update with `studio toolkit update ID --dry-run` to see removals. A batch with failures exits with a nonzero status. Rollback verifies saved files and grants without creating local trust. Check `studio doctor --security` after restoring a copied project.

## Updates and removal

Run `studio update --check` or `studio update --dry-run` from the npm global installation to preview the latest release. Run `studio update` to install it, sync global official plugins and skills, and refresh an existing macOS launcher in its current mode. Save your work and restart running servers and windows.

Use `studio update --all --dry-run` to include global npm plugins, skills and toolkits. Review permissions and toolkit changes before running `studio update --all --yes`. Local builds are skipped. Toolkit members follow their manifest. The program, installed launcher and selected global extensions update in one transaction. Studio stages changes before switching files. A failed check or missing approval cancels the update. A failure during the switch restores the previous files and installation records. If interrupted, run `studio update` again to recover before retrying. Keep the recovery files if restoration fails. Local environments still need their own sync.

Concurrent writers and recovery attempts are refused while the owner or a registered worker is active. After an interruption, run `studio update` using the same global installation. A recovery run only restores an uncommitted update or finishes cleanup for a committed one. If a file has changed or a backup cannot be verified, preserve `~/.studio/.updating/` and the npm staging directory. Resolve the conflict and retry. Do not delete the lock or the backups.

- For a project dependency, run `npm update @yaocoreai/studio`, then check the target environment with `npx studio sync --dry-run`.
- Review local changes and conflicts before syncing. Sync local environments separately. Use the corresponding `update` command to target a single npm extension.
- Preview a rollback of the last global sync with `studio rollback --global --dry-run`. To downgrade Studio itself, install a specific version with npm.
- Run `npm uninstall -g @yaocoreai/studio` for a global installation or `npm uninstall @yaocoreai/studio` for a project dependency. Removing Studio preserves environments and user files.

## Private plugin storage

Compiled views use `pluginStorage(useStudio(), area)` from `@studio/sdk`. Each plugin has separate `config` preferences, disposable `cache` and durable `data`. Declare `pluginStorage` in `services` and `plugin.storage.read` in `permissions`. Add `plugin.storage.write` for writes and deletion. These grants give no workspace file access. The caller supplies neither a plugin ID nor a filesystem path.

The default base is `~/.studio/plugin-storage/`. Set `STUDIO_PLUGIN_STORAGE_DIR` before startup or override individual areas with `STUDIO_PLUGIN_CONFIG_DIR`, `STUDIO_PLUGIN_CACHE_DIR` and `STUDIO_PLUGIN_DATA_DIR`. Use an existing absolute directory outside the workspace and user environment, without symlinks. Studio manages `.studio-plugin-storage/<area>/` beneath each custom base. Restart after changes. Existing records are not moved automatically. See `studio docs sdk pluginStorage --json`.

## Resource viewers

Word uses docx-preview in a sandboxed frame. Excel uses SheetJS in a worker with virtual rows and columns. Model services and ONLYOFFICE can use local or remote HTTP(S) addresses. Prefer HTTPS and verify each destination.

DOCX, PPTX and XLSX previews run locally by default. In Settings → Plugins → Files, optionally save a trusted ONLYOFFICE Docs 10.0+ service URL such as `https://office.example.com`. Enter the optional JWT secret and select **Test connection** to verify a sample DOCX converts to PDF without saving. Saving a secret requires vault authorization. The Files plugin stores ciphertext bound to this endpoint and requests decryption when signing. With no saved key, the server can use `STUDIO_ONLYOFFICE_JWT_SECRET`. To disable, remove any saved secret, clear the address and save. Confirm each full-file transfer separately. The conversion service may retain copies. Studio uploads directly to `/converter/from-file` and receives the PDF in the same response. Conversion opens no listening port. If the service lacks this endpoint, local preview remains available.

A resolved `project.types` contribution defaults to `presentation: "package"`. Space shows one resource and Quick Open includes the project. Search skips its contents. Use `"folder"` for expandable projects with searchable children. Both retain `dir: true`. Open as folder changes only the current tab. Unrecognized directories remain browsable subject to file service permissions.

Space contributes a basic text editor and folder browser to `resource.views`. Limit `condition` to `item.dir` for a general viewer. Use `match.dir` and `match.extensions` for specific suffixes. A temporary choice takes precedence over a suffix preference, automatic suffix match, general preference and automatic general match, in that order. Role and order apply within each scope. Space uses `fallback`. Set All files and All folders independently under Settings → General → Type mappings.

## Development and testing

Read [AGENTS.md](AGENTS.md) before making changes. Run these commands from the Studio repository root.

```sh
npm ci
npm run dev
```

Development mode links official plugins and skills into the development environment. To use an existing test workspace, run `npm run dev -- -w ./studio-debug --no-open -p 5287`. The first launch or a cache miss triggers a full build. Views and styles support hot updates. Unlock the vault again after a server restart.

The framework exposes a single root slot, `shell.root`. The layout supplies page and action slots. Plugins work together through the SDK, slots, commands, and services. Background services and the CLI remain available without a layout.

| Topic | Resources |
| --- | --- |
| Features, format limits, and acceptance scenarios | [Feature guide](docs/features.ai/index.mdx) |
| Plugin isolation, file filters, services, and extension protocols | [Runtime guide](docs/runtime.ai/index.mdx) |
| CLI, environment selection, and project skills | [CLI entry point](packages/cli/main.mjs), [environment management](packages/services/environment.mjs), [project instructions](packages/services/skill-guide.mjs) |
| Plugin development | [Official plugins](plugins/), [SDK](packages/sdk/), [shared UI](packages/ui/), [official skills](skills/official/) |

Test with a temporary HOME, workspace, browser profile, and fictional data. Run the checks in order.

```sh
npm run typecheck
npm test
```

Run `npm run test:architecture` to check architectural boundaries. Open the component gallery under **Settings → Appearance** to check themes, narrow screens, keyboard navigation, and accessibility manually.

## Plugin authorization and encryption

Compiled views call the privacy provider through the registry. Use `useAuthorization()` for grants, `useEncryption()` for the installation's own data, `useSecrets()` for credentials and `usePrivacy()` for built-in checks, masking and protection dialogs. Store only ciphertext in ordinary plugin storage for protected data. Moving storage does not move vault keys or secrets. Uninstall retains encrypted data. Losing the vault makes ciphertext unrecoverable.
