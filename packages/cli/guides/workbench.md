---
name: studio
description: Open files or folders in Studio when the user asks to see or review work in the workbench.
---

# Workbench operations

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
