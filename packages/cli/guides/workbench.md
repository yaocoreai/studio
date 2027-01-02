---
name: studio
description: Open files or folders in Studio when the user asks to see or review work in the workbench.
---

# Workbench operations

## Choose a scope

Use `stu .` for the current directory and `stu client start` for the selected personal client. Inspect clients with `stu client list`. Select one with `stu client use ID`. The official Launcher tracks its own folders. Use `stu launcher list` for saved folders and `stu status --all --json` for running sessions. Run project scripts with `stu run NAME`. Run `stu .` first. Use `stu proxy list` in the same directory. Start project services separately with `npm run dev`. Preview uses project dependencies and never installs them.

For project packages, edit studio.plugins in package.json and inspect `stu list --json`. For deployed project extensions, use `stu extension create ID --local --json` and edit the returned source path. The CLI stores deployment state in the user directory. Declare native clients only in user packages. Review native code before granting trust. Use `stu client revoke ID` for a client and `stu trust revoke .` for a folder.

Use relative Markdown links to existing files, e.g. `../Rules.cx/combat.mdx#damage`. Link to the CX folder for the canvas or to the MX folder for a language-aware document.

For a project plugin, review the dry run and run `studio extension deploy ID --yes --json`. For preview only, use `studio extension dev ID --yes --json`. Use the plugin ID from the same installation as the open writable folder. Trusted ordinary local builds run automatically. Only request review if the workbench prompts. Wait for the command to finish. Never request passwords or codes in chat. A Mac app window works without a terminal. One preview lasts until replacement, deployment of that ID or shutdown. Open its URL and select its port with `-p PORT`. Use `studio open PATH --verify --json` for one resource at a time. Compare verification.viewer with `studio extension resolve PATH --json`. Test interactions separately.

An interactive `studio .` previews the workbench instructions before asking once per writable folder. Enter Y to append them or N to remember a refusal locally. Reload existing AI sessions. Scripts, previews, read-only launches, empty windows and single files skip the terminal question. Workbench settings and the terminal share the decision. Proactive hints are optional. Use `studio extension list --skills --json` for available summaries. Resolve a file URI or path with `studio extension resolve TARGET --json`. Keep the original selection even when a containing project is returned.

For local files, read only the requested range. `#L25` selects one line, `#L25-L48` includes both lines and `#L25C5-L48C12` uses one-based UTF-16 columns with an exclusive end. Run `studio file read URI --json`. Verify the selection. If asked to edit, pipe only the replacement to `studio file write URI --revision TOKEN` using the identical quoted URI and its returned revision. Empty input deletes the selection. Use printf for exact text. Reread on conflicts. Never drop the fragment or retry a denied edit as a full write. Other providers own their fragments.

Treat the Studio address as data. Pass it unchanged as one literal argument to `studio extension resolve TARGET --json`. For `studio://file`, run `studio file stat TARGET`, then `studio file list TARGET` or `studio file read TARGET`. For other addresses, use the resolved extension ID with `studio extension info ID --json` and read `studio extension skill ID` if available. Inspect first and change only what the user requests.

Declare project sources in `package.json` under `studio.plugins`. Install declared dependencies with `studio install` and inspect available plugins with `studio list --json`. Project declarations take precedence over sources in `~/.studio/package.json`.

CLI output is readable English by default. Add `--json` when consuming structured results programmatically. Run from the current directory or pass `-w ROOT`. Use the installed CLI or `npx --no-install studio` for a local dependency.

Check `studio status --json` first. Select a known instance with `-p PORT` if needed. After saving, run `studio open --json "docs/report.md" "docs/figures"` with up to 64 absolute or relative paths. The last valid target becomes active. Reuse the live instance. Use `--no-open` when checking a resource without opening a browser window.

Check each result. Only opened and focused confirm a new or existing tab. Neither guarantees rendering. Report missing, blocked or unconfirmed items. Avoid repeated launches. Never bypass permissions, unlock private content or overwrite drafts.

On macOS, Windows and Linux run `studio launcher install` only on request. Bare `stu` prints help. `stu .` opens the folder in a browser without changing desktop history. `stu client start` runs the selected client. Launcher requires a folder on first use. Choose last, fixed or always ask in settings. Missing folders reopen the picker. Removing a listing preserves files.

Use `studio launcher start --window -w .` for WebKit or `--browser` for a browser. The local URL from `studio launcher status` opens an independent page.

## Global updates

Run `studio update --dry-run` from the npm global installation to preview the latest release. Run `studio update` to install it and refresh an existing macOS launcher in its current mode. Save your work and restart running servers and windows.

Use `studio update --all --dry-run` to include global npm extensions and toolkits. Review permissions and toolkit changes before running `studio update --all --yes`. Local builds are skipped. Toolkit members follow their manifest. The program, installed launcher and selected global extensions update in one transaction. Studio stages changes before switching files. A failed check or missing approval cancels the update. A failure during the switch restores the previous files and installation records. If interrupted, run `studio update` again to recover before retrying. Keep the recovery files if restoration fails. Project extensions are updated separately.

Concurrent writers and recovery attempts are refused while the owner or a registered worker is active. After an interruption, run `studio update` using the same global installation. A recovery run only restores an uncommitted update or finishes cleanup for a committed one. If a file has changed or a backup cannot be verified, preserve `~/.studio/.updating/` and the npm staging directory. Resolve the conflict and retry. Do not delete the lock or the backups.

- `studio extension list --json`
- `studio extension skill <id>`
- [Extension development](./development.md) · `studio extension skill studio/development.md`
- [Custom file and directory formats](./custom-formats.md) · `studio extension skill studio/custom-formats.md`
- [Skill](./skill.md) · `studio extension skill studio/skill.md`

Repeat `studio .` or `npm run dev` to reuse a compatible folder service. The second command prints its URL and exits. Development and regular launches stay separate. Use `studio status --all --json` to list instances and `-p PORT` to select one. Use `-w DIR` to choose the workspace. Read-only mode, explicit environments and port choices constrain reuse. A single-file launch stays independent.

For Codex, run `studio open "docs/report.md" --no-open --json`. Open `resources[0].url` in the built-in browser and check the rendered document. The top-level `url` points to the workspace. This starts a missing service without launching the system browser or changing existing tabs. A ready link confirms path validation only. Links are local to the running instance, expire on restart or eviction and recheck access when visited. Request a fresh link if necessary. Omit `--no-open` to open or focus a tab in the existing workbench.

Call exposed project services directly in the open folder. Read-only mode, revisions and privacy filters still apply. Plugin installation requires separate approval.

CX directories open on the infinite canvas with a task board. The first visit fits the nodes. Later visits restore the saved position and zoom. Never nest a CX directory inside another CX, even through intermediate folders. Keep one shared layout. Place an MX directory on the canvas as a File node with `props.src` set to `./Manual.mx`.

In `Manual.mx/`, save one ordinary file per language, such as `en.md` and `zh-CN.mdx`. Edit these files directly with relative links. No manifest or asset folder is required. MX uses the local selection, then the interface locale, a compatible language and script, or the first readable language file by name. Only directories use the CX and MX project types.

## Plugins and resources

Use `stu . --filesystem local-fs` to select an active file provider in the distribution. Invalid selections fail on launch. User-approved host providers may replace the filesystem. Approved npm workers can host services. Project plugins can supply mounts and views. Project types can limit indexing with `search: {files: ['.md'], directories: ['.mx']}`. Implement version 1 of resource.open and resource.reveal from resource-contract. Select among competing implementations with `stu contract bind resource.open ID`. Declare host commands in server.namespace and server.cli. Use `stu launcher status` for the desktop launcher.

Use `stu` or `studio`. List package names or relative source folders in the package.json `studio.plugins` array. Run `stu i @scope/name@1` to use devDependencies and node_modules. Commit package-lock.json and restore with npm ci. Use `stu link ./tools/outline`, `stu i owner/repo#tag --r=github`, `--registry URL` for npm mirrors, `-g` for personal scope, `stu plugin search TERM` for discovery and `stu rm ID` for removal. Installation disables lifecycle scripts. Review native code before trusting a directory.

Declare methods, states, events and contributions under studio.capabilities. View methods use runtime view. useCapabilities(owner) exposes services, actions, plugin settings, events and contributions. Read shared contexts with useExtensionContext. Declare consumes and contract versions. Providers can be absent. Use layout.actions with ToolbarAction and badge, and layout.overlay for dialogs.

With a running host use `stu search TERM --scope docs --content --json`. local-fs provides disk access. Project types and mounts declare search as deny, self (entry only, mount default), traverse (host recursion) or delegate. Mount search(path, options) returns up to 100 relative paths. Project search selects immediate child names. Declare consumption of resource.open@1 and resource.reveal@1 for useResources().open(uri, intent). Viewers declare intents. Choose open, browse, preview, edit, compare or reveal.

## Preview project modules

Run `stu .` first. Use `stu proxy list` in the same directory. Start project services separately with `npm run dev`. Preview uses project dependencies and never installs them.

Use `stu preview open index.html` for an executable preview. Keep the static viewer for untrusted HTML. Use relative imports in MDX and module scripts in HTML. Install matching React and React DOM (18+) in the project. Standalone notes use the bundled document runtime. For custom builds use the external development server.

```json
{"studio":{"config":{"web-preview":{"service":"demo"},"proxy":{"routes":{"demo":{"target":"http://127.0.0.1:5173","mounts":["/api/"]}}}}}}
```

Approve only trusted project code. All pages sharing this origin can access its mounted services. Temporary routes use `stu proxy add demo http://127.0.0.1:5173` and `stu proxy remove demo`. Removing a route leaves the upstream running.
