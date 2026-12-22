---
name: studio-workbench
description: Open files or folders in Studio when the user asks to see or review work in the workbench.
---

# Workbench operations

Run from the workspace root or pass `-w ROOT`. Use the installed CLI or `npx --no-install studio` for a local dependency.

Check `studio status --json` first. Select a known instance with `-p PORT` if needed. After saving, run `studio open --json "docs/report.md" "docs/figures"` with up to 64 relative paths. The last valid target becomes active. Reuse the live instance. Add `--start` only when authorized to launch a missing server or browser.

Check each result. Only opened and focused confirm a new or existing tab. Neither guarantees rendering. Report missing, blocked or unconfirmed items. Avoid repeated launches. Never bypass permissions, unlock private content or overwrite drafts.

On macOS run `studio app install` only on request. Choose a writable default on first launch or if missing. `studio` adds a terminal workspace. Switch manually from the sidebar. Use `--no-open` for tests.

Use `studio app start --window -w .` for WebKit or `--browser` for a browser. The local URL from `studio app status` opens an independent page.

## Global updates

Run `studio update --check` or `studio update --dry-run` from the npm global installation to preview the latest release. Run `studio update` to install it, sync global official plugins and skills, and refresh an existing macOS launcher in its current mode. Save your work and restart running servers and windows.

Use `studio update --all --dry-run` to include global npm plugins, skills and toolkits. Review permissions and toolkit changes before running `studio update --all --yes`. Local builds are skipped. Toolkit members follow their manifest. The program, installed launcher and selected global extensions update in one transaction. Studio stages changes before switching files. A failed check or missing approval cancels the update. A failure during the switch restores the previous files and installation records. If interrupted, run `studio update` again to recover before retrying. Keep the recovery files if restoration fails. Local environments still need their own sync.

Concurrent writers and recovery attempts are refused while the owner or a registered worker is active. After an interruption, run `studio update` using the same global installation. A recovery run only restores an uncommitted update or finishes cleanup for a committed one. If a file has changed or a backup cannot be verified, preserve `~/.studio/.updating/` and the npm staging directory. Resolve the conflict and retry. Do not delete the lock or the backups.
