# Choosing checks

Start with the smallest check that covers the behavior. Run from the repository root with Node.js 24 and installed dependencies. Use a disposable HOME, TMPDIR and browser profile. Use fictional fixtures.

| Change | Command | Coverage |
|---|---|---|
| Quick check | `npm test` | Source checks without a build |
| Plugin | `npm run test:plugin -- git` | Owner integration tests, excluding slow cases. Owners without local or related integration tests use the contract suite. |
| Paths | `npm run test:changed -- plugins/git/server.mjs` | Select by path. Omit paths to include staged, unstaged and untracked files. Unknown inputs select integration. |
| Public API | `npm run test:contracts` | Permissions, replacement providers, scoped requests, and SDK |
| Documentation | `npm run docs && npm run test:docs` | Generate command and offline references, verify links and examples |
| Integration | `npm run test:integration` | Incremental build and all integration cases including slow regressions |
| Browser | `npm run test:e2e` | Serial browser flows, including development and bundled modes |
| Release | `npm run verify` | Typecheck, clean build, integration and browser suites |

Run one browser file with `npm run test:changed -- tests/e2e/documentation.test.mjs`. Keep business tests in `plugins/ID/tests/integration` or `plugins/ID/tests/e2e`. Put cross-provider behavior in `tests/integration` or `tests/e2e`. Use the suffix `.test.mjs`.

Maintain command definitions in `packages/cli/commands.mjs`, shared chapters in docs and offline-only examples in `tools/manuals`. Run `npm run docs` after changes. The English and Chinese development guides and the kit are generated.

Separately run `npm run test:startup` for launch, installation or signing changes. For independent distributions run `npm run build:core`, pack the kit and run `npm run test:distribution -- /absolute/path/core.tgz --browser`. Native desktop checks require the platform-specific environment.

## Desktop development

Run from a checkout after `npm ci`. Choose one launch mode.

| Command | Behavior |
|---|---|
| `npm run dev` | Watch source files and print the browser URL. |
| `npm run dev:desktop` | Build, watch and open the current directory in Launcher. |
| `npm run dev:desktop -- -w /path/to/project -p 5174` | Watch this checkout while opening a specific folder on the requested port. |
| `npm run start:desktop -- -w .` | Open the existing build without watching. Run `npm run build` once if needed. |

Without a target, `start:desktop` follows Launcher startup preferences. Desktop development uses a separate terminal-owned session. It reuses a compatible development window for the same target. Save edits before updating. Frontend changes reload the view. A backend restart keeps the port and starts a fresh window session with a new one-use ticket.

On macOS, closing the development window ends its watcher. On Windows and Linux, Launcher uses an available app browser or the default browser. Stop the watcher with Ctrl+C in the terminal. Browser windows belong to the browser and may need to be closed separately.

## Other source commands

Use `npm run` to list scripts. Run `npm run cli -- --help` for the local Studio CLI. After the initial build, use `npm run build:incremental` to reuse unchanged outputs or `npm run build:plugin -- PATH` for one extension directory.

Use `npm run docs:check` to check generated references without writing files. Run `npm run typecheck` for TypeScript or `npm run test:architecture` for framework boundaries.

Performance checks are opt-in. Run `npm run bench:discovery` for resource lookup. After building, use Chrome for `npm run bench:explorer -- --trace` or `npm run bench:stress -- tree 1000`. Stress scenarios also include `tabs 10` and `text 1`.

[Acceptance](../acceptance.mx/en.mdx) · [Architecture](../architecture.mx/en.md)
