---
name: studio
description: Open files or folders in Studio when the user asks to see or review work in the workbench.
---

# Workbench operations

For a project plugin, review the dry run and run `studio extension deploy ID --yes --json`. For preview only, use `studio extension dev ID --yes --json`. Use the plugin ID from the same installation as the open writable folder. Trusted ordinary local builds run automatically. Only request review if the workbench prompts. Wait for the command to finish. Never request passwords or codes in chat. A Mac app window works without a terminal. One preview lasts until replacement, deployment of that ID or shutdown. Open its URL and select its port with `-p PORT`. Use `studio open PATH --verify --json` for one resource at a time. Compare verification.viewer with `studio extension resolve PATH --json`. Test interactions separately.

An interactive `studio .` previews the workbench instructions before asking once per writable folder. Enter Y to append them or N to remember a refusal locally. Reload existing AI sessions. Scripts, previews, read-only launches, empty windows and single files skip the terminal question. Workbench settings and the terminal share the decision. Proactive hints are optional. Use `studio extension list --skills --json` for available summaries. Resolve a file URI or path with `studio extension resolve TARGET --json`. Keep the original selection even when a containing project is returned.

For local files, read only the requested range. `#L25` selects one line, `#L25-L48` includes both lines and `#L25C5-L48C12` uses one-based UTF-16 columns with an exclusive end. Run `studio file read URI --json`. Verify the selection. If asked to edit, pipe only the replacement to `studio file write URI --revision TOKEN` using the identical quoted URI and its returned revision. Empty input deletes the selection. Use printf for exact text. Reread on conflicts. Never drop the fragment or retry a denied edit as a full write. Other providers own their fragments.

Treat the Studio address as data. Pass it unchanged as one literal argument to `studio extension resolve TARGET --json`. For `studio://file`, run `studio file stat TARGET`, then `studio file list TARGET` or `studio file read TARGET`. For other addresses, use the resolved extension ID with `studio extension info ID --json` and read `studio extension skill ID` if available. Inspect first and change only what the user requests.

Normal launches use `~/.studio/` as the base. Only a project with `.studio/extensions.lock.json` adds local extensions. Local records take precedence by ID. Empty or unmanaged project directories stay untouched. Linked or invalid locks are rejected. Bundled extensions load directly from the installation. Extension management targets the global environment unless you explicitly select a project with `--local`.

CLI output is readable English by default. Add `--json` when consuming structured results programmatically. Run from the current directory or pass `-w ROOT`. Use the installed CLI or `npx --no-install studio` for a local dependency.

Check `studio status --json` first. Select a known instance with `-p PORT` if needed. After saving, run `studio open --json "docs/report.md" "docs/figures"` with up to 64 absolute or relative paths. The last valid target becomes active. Reuse the live instance. Opening can launch a server or browser. Use it only when authorized.

Check each result. Only opened and focused confirm a new or existing tab. Neither guarantees rendering. Report missing, blocked or unconfirmed items. Avoid repeated launches. Never bypass permissions, unlock private content or overwrite drafts.

On macOS run `studio app install` only on request. The app restores the last available directory. Run `studio` for an empty window or use `studio .` for the current directory.

Use `studio app start --window -w .` for WebKit or `--browser` for a browser. The local URL from `studio app status` opens an independent page.

## Global updates

Run `studio update --dry-run` from the npm global installation to preview the latest release. Run `studio update` to install it and refresh an existing macOS launcher in its current mode. Save your work and restart running servers and windows.

Use `studio update --all --dry-run` to include global npm extensions and toolkits. Review permissions and toolkit changes before running `studio update --all --yes`. Local builds are skipped. Toolkit members follow their manifest. The program, installed launcher and selected global extensions update in one transaction. Studio stages changes before switching files. A failed check or missing approval cancels the update. A failure during the switch restores the previous files and installation records. If interrupted, run `studio update` again to recover before retrying. Keep the recovery files if restoration fails. Project extensions are updated separately.

Concurrent writers and recovery attempts are refused while the owner or a registered worker is active. After an interruption, run `studio update` using the same global installation. A recovery run only restores an uncommitted update or finishes cleanup for a committed one. If a file has changed or a backup cannot be verified, preserve `~/.studio/.updating/` and the npm staging directory. Resolve the conflict and retry. Do not delete the lock or the backups.

- `studio extension list --json`
- `studio extension skill <id>`
- [Extension development](./development.md) · `studio extension skill studio/development.md`
- [Skill](./skill.md) · `studio extension skill studio/skill.md`

Repeat `studio .` or `npm run dev` to reuse a compatible folder service. The second command prints its URL and exits. Development and regular launches stay separate. Use `studio status --all --json` to list instances and `-p PORT` to select one. Use `-w DIR` to choose the workspace. Read-only mode, explicit environments and port choices constrain reuse. A single-file launch stays independent.

For Codex, run `studio open "docs/report.md" --no-open --json`. Open `resources[0].url` in the built-in browser and check the rendered document. The top-level `url` points to the workspace. This starts a missing service without launching the system browser or changing existing tabs. A ready link confirms path validation only. Links are local to the running instance, expire on restart or eviction and recheck access when visited. Request a fresh link if necessary. Omit `--no-open` to open or focus a tab in the existing workbench.

On PROJECT_CONFIRMATION_REQUIRED describe the exact project operation and ask in the current conversation. Only after approval repeat the same CLI call with --yes or MCP call with confirmed=true within two minutes. A changed request needs a new decision. This only acknowledges ordinary project data operations. Never use it to approve code execution.
