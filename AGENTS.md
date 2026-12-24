# Studio repository maintenance

These instructions apply to contributors. Never distribute this file as a user's workspace guide.

## Before editing

- Read [README](README.md). For host or plugin interactions read [runtime contracts](docs/runtime.ai/index.mdx). Check [acceptance criteria](docs/features.ai/index.mdx) and the owning plugin's manifest, entry, slots and tests.
- Trace the provider, contributor, caller, permission checks and behavior when disabled or missing. Plan success, denial, error and cleanup tests before changing file, privacy, settings or cross-window behavior.
- Keep code, comments, default documents and fixtures in English. Put Chinese documents in matching `-zh` files and translated UI strings in language resources. Check all supported languages.
- Keep `archive/` reference-only. Never import or copy it into code, builds or tests. Avoid unsolicited compatibility branches or migrations.

## Workspaces and discovery

- Use OS paths and equivalent `studio://file` addresses. Resolve relative paths from the launch directory or a single file's parent. Empty windows have no base. Allow absolute paths outside the folder subject to the same permissions, privacy filters, read-only and version checks. Never partition extensions or vaults by path or workspace ID.
- `studio` opens an empty window, `studio .` a folder, and `studio ./report.md` a file without its parent environment. Start with `~/.studio/`. Overlay a real local directory only for a launch folder with `.studio/extensions.lock.json`. Local type and ID shadow global copies even when disabled or pending. Explicit `--local`, `--global` and `--home` are exclusive. Reserve local scope for extension management and development.
- Load bundled extensions from the distribution. Never copy them into a project or user home. Ordinary startup must leave unmanaged folders and scripts untouched.
- Read project instructions only through the file service. Follow the [discovery format](README.md#ai-discovery) without embedding its markers here. Accept one complete ordered block. Preserve outside text and line endings. Reject links, conflicts, missing boundaries, duplicate markers, filtered rewrites and read-only writes.
- Layout prompts once per writable folder on interactive startup. Remember rejection by absolute path. Skip empty windows, single files, previews, dry runs and read-only sessions. Use [skill-guide](packages/services/skill-guide.mjs) to preview and confirm user choices at first connection or in Workbench settings. Refresh only opted-in entries after successful writable startup or extension changes. Remove invalid summaries and skip unchanged writes.
- Keep workbench and extension switches independent. Extension discovery defaults off. Store only the locator, selected one-line summaries and queries in the managed block. No separate selection table. A manifest declares optional `skill` and `resources`. CLI, MCP and settings validate activation, integrity, source and authorization without executing plugins. Direct queries work without discovery. Guides never grant trust, file access or decryption.

## Architecture and UI

- The default [preset](presets/default.json) contains `layout`, `dashboard`, `explorer`, `privacy`, `files` and `document`. Core exposes only `shell.root` and mounts at most one layout. Keep services and CLI available without a layout. Preserve the preset unless explicitly asked.
- Layout owns navigation, settings, theme and overlays. Dashboard renders the 12-column widget grid. Explorer owns trees, tabs, resource opening, recents and favorites. Privacy owns filtering and vault operations. Files owns ordinary viewers and editors. Document owns AI projects, canvas, boards and exchange.
- Keep business behavior out of Core, SDK and shared UI. Avoid ID or suffix dispatch there. Use public contracts equally for all extensions. Validate installation identity from host records. Enforce isolation, activation, permission, version, input/output and read-only checks. Missing required providers fail closed. Optional providers may disappear independently.
- Declare and render `exposes.slots`. Register `contributes.slots` in priority order. Separate host `services`, extension `provides` and `consumes`. Validate callers and dependencies on every invocation. Exchange change markers and re-query under caller permissions. Share only declared non-sensitive settings through `consumesSettings`. Keep values out of snapshots. On unload or replacement release services, handlers, subscriptions, timers, tasks and views.
- Require explicit trust for native execution in a separate process. Bind authorization to the reviewed digest and execution mode. Use trusted confirmation views. A verifier cannot approve itself. Recovery restores trusted bindings only. Never inject extension server code into the host.
- Use public SDKs only. No cross-plugin DOM access, internal imports, direct disk access or hand-edited build output. Explain why any new contract is reusable, specify permissions and failures, and test it independently without default packages.
- Use `@studio/ui` controls, menus, fields, overlays, tooltips, notifications and preference rows. Follow the shared Zinc theme. Keep native semantics for media, documents and drawings. No duplicate primitive libraries, native dialogs, handmade controls, fake ARIA roles or separate overlays. Add reusable missing primitives to the component catalog. Test keyboard use, focus, scrolling and narrow layouts.
- Layout shows Developer interfaces before AI guide for active extensions with guides. Generate public SDK and UI indexes from declarations. Keep internal APIs private.
- Core validates shortcuts and dispatch. Declare primary and secondary bindings in the manifest. Register qualified commands once using `useKeybinding`. Restrict view commands to mounted views. Global launch requires `publicLauncher`. Validate frame origin, active registration and permissions. Never forward raw keys. Test conflicts, prefixes, timeout, IME, focus, unmount, hot replacement and denial.

## Files and privacy

- Route all access through the common file service. Preserve ordered read, write, import and export filters. Unmatched ordinary files pass through. Use SDK resource addresses, selections and AI instructions. Never expose drafts or secrets through clipboard metadata.
- For selections preserve the quoted URI including its fragment and revision. Read with `studio file read URI --json`. Write only requested changes over stdin with `studio file write URI --revision TOKEN`. Lines are inclusive. UTF-16 columns are one-based and end-exclusive. Reject split surrogate pairs. Bind revisions to full content and original URI. Never bypass refusal by rewriting the whole file.
- Above 4 MiB stream and validate all UTF-8. Limit selected and replacement text to 4 MiB each. Require independent synchronous range guards from every matching filter, including final flush. Reject unsafe transforms. Test CLI, MCP, SDK, BOM, line endings, multibyte boundaries, conflicts, refusals and temporary cleanup.
- User unlock never grants AI access. Only authorized human views may temporarily reveal protected data. Keep whole-file views read-only. Ordinary reads, streams, indexes, exports and extensions receive masked or encrypted content regardless of unlock. Never trust caller-supplied mode flags or fall back to plaintext. Keep secrets, mappings, keys and tokens out of files, drafts, snapshots, logs, caches, model context and generic APIs.
- Use one vault per OS user at `~/.studio/privacy/vault/` with server-managed keys in `~/.studio/keys/`. Never probe project vaults. Sessions are per window. Verify all configured factors. Default idle timeout is 30 minutes. Zero disables idle expiry only. Only trusted user activity in the current tab can renew a session. Revoke on lock, expiry, failure or restart.
- Run local filtering first. Each model request requires explicit confirmation of endpoint, scope and filtered text. Require separate visual confirmation. Allow local or private endpoints only, without redirects. Validate suggestions against source and require human selection. Fail closed.
- Confirm encryption, removal, plaintext restoration and preview publication. Verify encrypted readback and source version before removing plaintext. Never overwrite existing recovery targets. Preserve edits during saves and across windows. Workbench permissions do not provide OS isolation.

## Documentation and validation

- Maintain [CLI commands](packages/cli/commands.mjs). Use `studio extension` for extension operations and `studio docs` for contracts. Keep both READMEs, guides, runtime contracts, acceptance criteria, development skills and interface tests synchronized. Run `node tools/command-docs.mjs` and `node --test tests/integration/documentation.test.mjs`. Document implemented behavior only.
- Use disposable HOME, TMPDIR, browser profiles, fictional data and mocked external services. Never test against the user's project environment, credentials, vault or keychain. Only explicit releases authorize official GitHub and npm access and global installation. Keep runtime tests isolated.
- Add regression tests. Check disabled, missing, denied, read-only and conflict paths. Cover discovery opt-in, tampering, traversal and cleanup. Privacy tests include lock, unlock, expiry, bypass attempts and protected data across disk, APIs, streams and model requests.
- Before committing run `npm run typecheck` then `npm test`. For UI changes run overlay boundaries and relevant browser tests. For startup, environment, manifest, build, runtime, layout or preset changes run `npm run verify`. Report failures, skipped and unrun checks explicitly.
- Verify cold and cached development, installed CLI and signed launches in two fresh isolated rounds after the final fix. Check folder, file and empty windows in a real browser, including layout, widgets, explorer, content and failed assets. HTTP success alone is insufficient. Check retired and corrupt records without mutating read-only state.
- macOS App and `studio app start` restore the last writable folder when appropriate. Explicit targets win. Preserve terminal ownership, signed-product isolation, port and read-only boundaries. Use one-time handoff credentials without privacy grants. No daemon. Check concurrent launches, bidirectional switching, recent folders, idle exit and stale paths.
- Desktop changes require `npm run verify` and `npm run test:mac` with Xcode tools, Chrome, Accessibility and fresh signing fixtures. Use LaunchServices and real windows. Never change default associations. Only run `npm run test:finder` with explicit foreground permission. Target only matching temporary windows. Stop and clean up on failure. Test default associations in a disposable account or VM.

## Official releases

1. Check diffs, remote branches, tags and public npm versions. Choose an unused version, synchronize manifests, lockfile and public kit. Preserve prior release notes.
2. Run required tests, build, pack and inspect contents and hashes. Commit and push the reviewed source and tag. Create a GitHub release with the verified archive. Mark development versions as prereleases.
3. Publish the identical archive with `npm publish ARCHIVE --access public --tag latest`. Use official browser authorization. Never expose credentials. Poll public version metadata, dist-tags and latest integrity. HTTP acceptance alone is insufficient.
4. For delayed visibility inspect npm staging and version lifecycle status. Resolve validation problems, verify pending artifacts before approval, and monitor until downloadable. Never upload duplicates or hide staging failures with a new version. Diagnose prolonged outages and report concrete external blockers.
5. Download from the official registry with a fresh cache and compare with the GitHub asset. Verify the active CLI path and prefix, install `npm install -g @yaocoreai/studio@latest --prefer-online`, then check `studio --version` and the global npm listing.
6. Use the registry-installed CLI to launch an isolated workspace. Test precise tail reads and writes on a file of at least 64 MiB, unchanged surrounding bytes, rereads and stale revision denial. Clean up temporary services and fixtures. Report release URLs, registry version, latest tag, installed version and actual results.

## Independent distributions

Only trusted distribution builds may bind host services. Verify signatures, server ownership, runtime digests and verifier identity. Use the shared registry, published view grants and `@studio/sdk/server`. Keep business code and compilers out of Core. Build trusted source only. Each extension owns its package and lockfile. Install dependencies per platform with `npm ci`. Reject missing required dependencies and links.

Run `npm run test:distribution -- /absolute/path/core.tgz --browser` with the isolated public kit and dependencies. Verify no bundled defaults or business index, then check the signed product after removing extension source, including Three.js, actual file operations, filtering, tasks and read-only refusals.
