---
name: studio-skill-dev
description: Write, validate and package Studio skills and supporting resources.
---

# Skill development

Match tasks against names and descriptions in the root `AGENTS.md`. Run `studio skill show <id>` only for a match. Descriptions are limited to 120 characters. Use public, non-sensitive metadata. The index omits skill bodies, installation paths and plugin catalogs. Keep `studio skill active --json` for diagnostics.

Selection, deselection, enabling, disabling, updates, rollback and uninstall refresh the active index in the current workspace. An empty selection keeps the markers. Keep personal instructions outside the managed block. Global changes never scan other workspaces. Other connected projects refresh their existing index on the next writable launch without another `studio init`. Unconnected projects, read-only sessions, dry runs and plugin previews skip this write. Unchanged indexes keep their timestamps. Uninstall removes the index entry and preserves the project selection. Use matching environment flags for refresh and retrieval.

Open the extension directly under Skills or Plugins. Verify the type, distribution (Official, Community or Self-maintained) and installation scope. Development previews and deployments are self-maintained. Ordinary packages are community extensions. For matching IDs of the same type, verify one project entry, the overridden global version and no fallback when disabled. Preview, connect and select from the skill details. Plugin toggles affect the owning environment. Labels grant no trust.

1. Identify when the skill should run and what the user expects it to produce. Add a companion plugin only for UI or host behavior. Choose a unique lowercase ID with hyphens.
2. Create three files at the package root. The example uses `report-review`. Keep the IDs, versions and descriptions consistent.

package.json
```json
{"name":"studio-skill-report-review","version":"1.0.0","files":["skill.json","SKILL.md","references","scripts","templates"],"studio":{"type":"skill","manifest":"skill.json"}}
```

skill.json
```json
{"id":"report-review","type":"skill","apiVersion":1,"version":"1.0.0","title":"Report review","description":"Check reporting criteria and totals."}
```

SKILL.md
```markdown
---
name: report-review
description: When asked to review a report, check reporting criteria and totals and list discrepancies.
---

Group records by period and unit. Recalculate each total and report the original value, computed value and row number. Flag any figures that cannot be verified.
```

3. Include decision steps and acceptance criteria. Link supporting material in `references` using relative paths. Put repeated calculations in `scripts` and output examples in `templates`. Explain script inputs, outputs and side effects. Exclude credentials, real samples and instructions to bypass file permissions.
4. Inspect the file list with `npm pack --dry-run`, then run `npm pack`. Use an isolated temporary HOME and workspace for `studio skill install ./package.tgz --local` and `studio skill list --local`. Test matching and unrelated requests, missing inputs, activation and deactivation. Obtain separate approval before linking a skill to an external AI tool. Do not automatically edit project instructions or publish the package.

## Project selection and context budget

Use --global for personal installation and --local for project installation. Select only after explicit connection. In a temporary workspace run `studio init`, `studio skill select <id>` and `studio skill active --json`. Request `studio skill show <id>` only for matching tasks. After `studio skill unselect <id>`, verify the body is denied and another workspace and environment switches remain unchanged. Review disabled or pending sources without automatically granting trust. Move long details into references and query `studio plugin interfaces <id> --json` on demand.

## Discover only the capabilities you need

Keep discovery and acceptance steps in the skill. Run studio docs service interactive-document.list-tasks --json only when needed. Check version, inputs, permissions and side effects. Reading a contract grants no execution rights. Keep catalogs out of AGENTS.md and never use private endpoints to reveal protected data.

## Shortcuts

Verify plugin command declarations. Refer users to Settings → Keyboard shortcuts for effective mappings. Never treat a key as permission or simulate confirmation.

`studio docs keybindings --json`

Use `primary` or `keys` and optional `secondary` (for example `Leader J`) with one handler. Check both project mappings and the current leader before suggesting keys.

## Global updates

Run `studio update --check` or `studio update --dry-run` from the npm global installation to preview the latest release. Run `studio update` to install it, sync global official plugins and skills, and refresh an existing macOS launcher in its current mode. Save your work and restart running servers and windows.

Use `studio update --all --dry-run` to include global npm plugins, skills and toolkits. Review permissions and toolkit changes before running `studio update --all --yes`. Local builds are skipped. Toolkit members follow their manifest. The program, installed launcher and selected global extensions update in one transaction. Studio stages changes before switching files. A failed check or missing approval cancels the update. A failure during the switch restores the previous files and installation records. If interrupted, run `studio update` again to recover before retrying. Keep the recovery files if restoration fails. Local environments still need their own sync.

Concurrent writers and recovery attempts are refused while the owner or a registered worker is active. After an interruption, run `studio update` using the same global installation. A recovery run only restores an uncommitted update or finishes cleanup for a committed one. If a file has changed or a backup cannot be verified, preserve `~/.studio/.updating/` and the npm staging directory. Resolve the conflict and retry. Do not delete the lock or the backups.
