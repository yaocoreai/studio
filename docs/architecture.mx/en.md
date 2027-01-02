# Studio architecture

For live contract and app queries, keep `stu .` running in one terminal and run the queries from the same directory in another.

[Simplified Chinese](zh-CN.md) · [Getting started](../../README.md) · [Runtime contracts](../runtime.mx/en.mdx) · [Plugin tutorial](../plugin-development.mx/en.mdx)

## Choose an entry point

| Goal | Entry | Owner |
| --- | --- | --- |
| Browse a checkout | `stu .` | CLI and browser |
| Read a single file | `stu ./report.md` | File service, without the parent project environment |
| Return to a notebook | `stu client start` | Selected user client |
| Run a project script | `stu run dev` | The project's npm scripts |
| Proxy local services | `stu proxy list` | `proxy` |
| Show a file in an agent browser | `stu open ./report.md --no-open --json` | Open `resources[0].url` on the same machine |

`stu` and `studio` share one CLI. A bare command shows help. The launch folder supplies the base for relative paths. A project does not need a Studio configuration directory. Use `stu status --all --json` to distinguish sessions. A new browser tab can share a folder service while retaining its own unsaved edits. Save before switching. A terminal owns its service even when tabs close.

## Composition

The [minimal preset](../../presets/minimal.json) contains no plugins. The [default preset](../../presets/default.json) supplies the workbench. The [desktop preset](../../presets/desktop.json) also identifies bundled clients and a default. A layout occupies `shell.root`. A service or command can run without a layout. The following table describes the default composition, not a list of IDs reserved in every distribution.

| Plugin | Responsibility |
| --- | --- |
| `layout` | Navigation, settings, theme and overlays |
| `dashboard` | Home page and widget grid |
| `explorer` | File tree, tabs, history and resource actions |
| `authorization` | Terminal verification and trust review |
| `privacy-contract` | Versioned resource privacy definitions |
| `resource-contract` | Resource opening and reveal definitions |
| `privacy` | Redaction, encryption, vault and protected reads |
| `files` | File recognition, viewers and editors |
| `web-contract` | Web module contracts |
| `service-contract` | Service discovery contracts |
| `proxy` | Proxy local services |
| `web-preview` | Preview project modules |
| `canvas` | Infinite canvas and task board |
| `multilingual` | Multilingual document selection |
| `mdx` | MDX component preview |
| `git` | Repository status, history and version control |
| `sitenera` | Site projects, themes and authorized CMS resources |
| `local-fs` | Local filesystem provider and search |
| `language-de` | Interface language |
| `language-en` | Interface language |
| `language-ja` | Interface language |
| `language-ko` | Interface language |
| `language-zh-cn` | Interface language |
| `theme-zinc` | Default theme |

## Install and inspect

1. Declare npm package names or relative source directories in the `studio.plugins` array of the project's `package.json`. Use `stu link ./tools/example` for local development. Use `stu i @scope/name@1` for an npm development dependency or `stu i owner/repo#tag --r=github` for GitHub. These are example names. Commit the package manifest and npm lockfile. Use `npm ci` to reproduce the locked tree.
2. Inspect sources with `stu list --json`. Personal packages use `-g` and `~/.studio/package.json`. A project declaration takes priority. Studio reads the selected launch directory without walking up the directory tree.
3. Use `stu extension list --json` for workbench extensions and `stu extension list --skills --json` for available guides. The deployment workflow uses `stu extension create ID --local --json`, the returned source directory, then `stu extension deploy ID --local --dry-run`. Review the plan before approving. The source manifest is `package.json` with a `studio` object. Local deployment records live under `~/.studio/projects/<hash>`, keyed by the canonical directory. Let the CLI maintain them.
4. Review native code before `stu trust .`. Permanent folder trust covers future changes. Use `stu trust revoke .` to withdraw it. Native client approval is separate and bound to the reviewed version. A guide, directory listing or contract declaration grants no execution authority.

## Resource and plugin boundaries

A link such as `./aaa.md#intro` resolves from its containing document. Preserve the fragment. For a managed target, ask `stu extension resolve TARGET --json` for the owner. Use `stu resolve TARGET --base URI` for address resolution. The file service handles local paths and `studio://file` addresses. A mount supplies its own child resources. A viewer uses the resulting resource and its revision. Without a matching project provider, a directory named `demo.github` remains a directory.

Use `stu search TERM --scope docs --content --json` against a running host. A project or mount can deny search, expose only itself, permit framework traversal or delegate search to its provider. The respective values are `deny`, `self`, `traverse` and `delegate`. A mount defaults to `self`. Respect provider restrictions at every boundary.

Choose a method for a request with a result, state for a shared value, an event for notification and a contribution for a slot. A versioned contract describes the requirements for interchangeable implementations. Define it in `studio.contracts`, implement it with `provides[].implements` and request it in `consumes`. Check `stu contract providers resource.open` before choosing a provider with `stu contract bind resource.open ID`. Handle missing optional capabilities in the UI. A binding cannot bypass permissions.

Privacy capabilities are per resource. Check `privacy.resource` and `privacy.get-capabilities` before offering redaction, encryption or decryption. Keep detection, authorization and protected writes separate. Confirm the scope and recheck the revision before writing. See the [privacy checks](../../plugins/privacy/docs/privacy-acceptance.mx/en.mdx).

### Replacing the shell

Declare a renderable `shell.root` in `studio.contributes.slots`. Selection uses the contribution ID. `useStudio().shellOwner` returns the plugin ID, which may differ. Development trust does not automatically approve a root view. Public prompts and viewer settings default to the owner's `show-prompt` and `open-settings` actions. Components can also target a declared action or versioned contract. The command bridge remains restricted to granted views.

System language selection checks active language contributions before falling back to bundled locales. Declare `skill/SKILL.fr-CA.md` and `skill/SKILL.fr.md` in `studio.resources` for regional and language fallback to the default guide. Terminal prompts only use distribution dictionaries.

## Documents and applications

Use plain Markdown for reading. A `Manual.mx/` directory contains ordinary language files such as `en.md` and `zh-CN.mdx`. An explicit language choice wins, followed by interface-language matching and a readable fallback. CX owns an infinite canvas and task board. It restores the viewport and can reference MX. Never nest CX. Keep interactive examples self-contained. Prefer an independent HTML page or application for complex tools, long-running connections and game debugging. Use npm scripts or a project CLI to launch it.

## Clients and signing

Use `stu client list`, `stu client use ID` and `stu client start` to select the personal client. `stu launcher start` explicitly selects the official implementation for that invocation. It keeps its own folder list in `~/.studio/data/launcher/settings.json`. Select a folder on first launch. Choose last, fixed or always ask. Removing a record leaves the folder intact. CLI launches do not update this history.

A native client runs with user privileges. Install at user scope, review the code, and use `stu client revoke ID` to invalidate subsequent approval. Use `stu client disable ID` to prevent launches. Signed products select their own integration at build time. A personal preference cannot replace that code. Follow the [native client guide](../../clients/launcher/README.md) and the [independent Orbit test](../../tests/macos/orbit.test.mjs). Local ad hoc signing does not establish Developer ID or notarization.

[Design](../philosophy.mx/en.mdx) · [Runtime](../runtime.mx/en.mdx) · [Security](../security.mx/en.mdx) · [Commands](../cli.mx/en.mdx) · [Distribution](../distribution.mx/en.mdx) · [Testing](../testing.mx/en.md)
