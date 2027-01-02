# Studio repository maintenance

These instructions apply to contributors. Never distribute this file as a user's workspace guide.

## Framework design philosophy

Treat files and directories as resources. A project plugin adds meaning to a resource. Prefer portable formats such as Markdown, HTML and JSON that people and tools can use outside Studio. When an optional viewer is absent, preserve ordinary browsing wherever access rules allow. Never bypass a required filter or authorization check.

Choose where a change belongs in this order. Stop at the first option that meets the need.

1. Reuse the OS, browser, npm or existing project dependencies. Keep complex applications independently runnable and integrate them through a component, service or proxy when useful.
2. Extend the plugin that owns the data and its write rules. Dashboard arranges widgets. Canvas contributes open tasks and moves cards on its own board. Other plugins can contribute their own widgets.
3. Create a plugin when the capability has an independent lifecycle. Verify that disabling it removes its contributions without breaking unrelated resources.
4. Reuse a public contract for cross-plugin access. Introduce a contract only for a concrete interaction between independent providers and consumers. Document the data owner, permissions, failures and behavior when a provider disappears.
5. Change Core only for a general mechanism that public extension points cannot provide. Explain the missing capability and why it cannot live in a plugin. Keep format names, plugin IDs and business rules out of the mechanism.

Bundled plugins are defaults. Verify that an independent plugin can perform the same operation through the public SDK under equivalent grants, with the default provider disabled. Treat any gap as an architecture issue to investigate. Test denied access and cleanup as well as success.

## Before editing

Read the [overview](README.md) and the relevant owner manifest, implementation and tests. For host interactions check the [runtime](docs/runtime.mx/en.mdx) and [architecture](docs/architecture.mx/en.md). Follow the applicable contributor instructions below. These are maintained in source only.

- [Workspace discovery, deployment and managed instructions](tools/maintenance/workspaces.md)
- [Plugin lifecycle, SDK, slots, settings and UI](tools/maintenance/architecture.md)
- [File operations, revisions, privacy, AI and vaults](tools/maintenance/privacy.md)
- [Native clients, launch, signing and macOS testing](tools/maintenance/desktop.md)
- [Independent distributions and public kit](tools/maintenance/distribution.md)
- [Official releases](tools/maintenance/release.md), only on explicit release requests

Trace ownership, callers, permissions, failures and cleanup. Keep business rules in the owner. Keep source, comments and fixtures in English. Use paired translations and check all supported UI languages. Keep archive/ reference-only. Avoid unsolicited compatibility paths and migrations.

## Non-negotiable boundaries

- Use the common file service, including for project instructions. Preserve filters, read-only state and version checks. Never turn a denied selection edit into a whole-file write.
- Human unlock never grants AI access. Keep sensitive data out of files, snapshots, logs, model context and generic APIs. Require all configured factors and trusted confirmations.
- Require explicit trust for executable plugins. Bind decisions to the reviewed mode and digest. Run Server Workers out of process. Never load extension server code into Core. Workbench grants do not isolate the OS.
- Use the public SDK for independent and bundled plugins. Preserve the default preset unless explicitly requested. Keep required providers fail-closed.
- Use disposable HOME, TMPDIR and browser profiles, fictional data and mocked services. Never test with user projects, vaults, credentials or keychains. Only explicit releases authorize official GitHub and npm access or global installation.
- Do not change system associations. Finder tests require explicit foreground permission.

## Focused verification

Use the smallest relevant [test scope](docs/testing.mx/en.md). Reuse passing results for unchanged code.

- Run `npm test` for quick checks or `npm run test:plugin -- ID` for an owner. Add focused denial, failure and cleanup cases for changed behavior.
- For public interfaces run `npm run test:contracts`. Verify a third-party implementation with default providers disabled and equivalent grants.
- For docs and CLI changes run `node tools/command-docs.mjs` and `node --test tests/integration/documentation.test.mjs`. Maintain commands in packages/cli/commands.mjs. Keep public guides and declarations synchronized. Never hand-edit generated output.
- Run affected browser flows, including overlays for overlay changes. Run startup separately for launcher, installation or signing changes. Follow the desktop checklist when applicable.
- Reserve `npm run verify` for releases, broad cross-system changes or explicit requests. Report failures and any requested checks not run.
