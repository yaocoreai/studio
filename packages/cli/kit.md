# Studio developer kit

Desktop Studio includes Node.js, React, React DOM, TypeScript, esbuild and SDK declarations. No system Node.js check is needed there. The npm edition installs build tools only on request. Check `studio extension toolchain --dry-run --json`. If the status is `missing`, run `studio extension toolchain` once from a trusted directory. This downloads pinned tools from your configured npm registry into a shared user cache without modifying the project. Existing project dependencies take precedence. Install extra libraries locally.

For the npm edition, check `node --version` and `npm --version` before starting Studio. For an on-demand standalone build, check them before preparing missing tools. If either command is missing or Node.js is older than 24, we recommend installing [Node.js 24 or later with npm](https://nodejs.org/). Reopen the terminal and repeat both checks. If detection still fails, check PATH.

In distribution.json, set `"toolchain": "bundled"` (default) for offline development or `"toolchain": "on-demand"` for a smaller runtime. Both include the SDK. The status is `bundled` for built-in tools and `ready` for a prepared cache. When building a bundled distribution from the npm edition, prepare the tools first.

Use Node.js 24. Run `node packages/cli/index.mjs` in place of `studio` if the CLI is not on PATH. Run commands in a new directory. Keep signing keys outside it.

## Framework design philosophy

Treat files and directories as resources. A project plugin adds meaning to a resource. Prefer portable formats such as Markdown, HTML and JSON that people and tools can use outside Studio. When an optional viewer is absent, preserve ordinary browsing wherever access rules allow. Never bypass a required filter or authorization check.

Choose where a change belongs in this order. Stop at the first option that meets the need.

1. Reuse the OS, browser, npm or existing project dependencies. Keep complex applications independently runnable and integrate them through a component, service or proxy when useful.
2. Extend the plugin that owns the data and its write rules. Dashboard arranges widgets. Canvas contributes open tasks and moves cards on its own board. Other plugins can contribute their own widgets.
3. Create a plugin when the capability has an independent lifecycle. Verify that disabling it removes its contributions without breaking unrelated resources.
4. Reuse a public contract for cross-plugin access. Introduce a contract only for a concrete interaction between independent providers and consumers. Document the data owner, permissions, failures and behavior when a provider disappears.
5. Change Core only for a general mechanism that public extension points cannot provide. Explain the missing capability and why it cannot live in a plugin. Keep format names, plugin IDs and business rules out of the mechanism.

Bundled plugins are defaults. Verify that an independent plugin can perform the same operation through the public SDK under equivalent grants, with the default provider disabled. Treat any gap as an architecture issue to investigate. Test denied access and cleanup as well as success.

## One independent layout

Run `studio extension create vendor --ui` to generate a standalone shell. The installed runtime supplies the React toolchain. Edit index.tsx. SDK and UI imports resolve through the bundled compiler. The generated tsconfig points to the public declarations in types. For a blank static package replace --ui with --standalone. This generates a single package.json with the plugin declaration in its studio field.

In the parent directory of vendor, use the following commands. Stop dev with Ctrl+C. Each build requires a fresh output path.

```sh
studio extension dev vendor --standalone
studio extension build vendor
studio extension verify vendor
studio extension pack vendor
```

The default archive path is `./vendor-1.0.0.tgz` in the current directory. Use `--output FILE` to choose another path.

## Develop plugins with the installed runtime

The runtime includes Node, the CLI, plugin SDK, declarations and project template. Bundled builds also include native esbuild for the target platform. Verify the release with a trusted kit and independent public key. Use the installed CLI in a writable practice folder. Without a studio command, replace `studio` below with `"$RUNTIME/node" "$RUNTIME/packages/cli/index.mjs"` where RUNTIME points to the verified runtime directory.

Desktop Studio includes Node.js, React, React DOM, TypeScript, esbuild and SDK declarations. No system Node.js check is needed there. The npm edition installs build tools only on request. Check `studio extension toolchain --dry-run --json`. If the status is `missing`, run `studio extension toolchain` once from a trusted directory. This downloads pinned tools from your configured npm registry into a shared user cache without modifying the project. Existing project dependencies take precedence. Install extra libraries locally.

For the npm edition, check `node --version` and `npm --version` before starting Studio. For an on-demand standalone build, check them before preparing missing tools. If either command is missing or Node.js is older than 24, we recommend installing [Node.js 24 or later with npm](https://nodejs.org/). Reopen the terminal and repeat both checks. If detection still fails, check PATH.

In distribution.json, set `"toolchain": "bundled"` (default) for offline development or `"toolchain": "on-demand"` for a smaller runtime. Both include the SDK. The status is `bundled` for built-in tools and `ready` for a prepared cache. When building a bundled distribution from the npm edition, prepare the tools first.

Once the tools are ready, try this example in a product with layout tabs. After creation, edit the heading in `field-notes/index.ts` and review the manifest and permissions before building and previewing the plan.

```sh
studio extension create field-notes --tab
studio extension build ./field-notes
studio extension deploy ./field-notes --local --dry-run
```

After review, run `studio extension deploy ./field-notes --local --yes` and complete product authorization. Open the same folder with that distribution and select field-notes to check the heading. Ordinary installation fails without a trusted verifier.

If the project supplies only part of the React stack, complete the local installation to avoid mixing versions. Run these commands in the same practice folder and authorize deployment after review.

```sh
studio extension create trail-card --project
studio extension build ./trail-card
studio extension deploy ./trail-card --local --dry-run
studio extension deploy ./trail-card --local --yes
```

## Composition and release

Create distribution.json next to vendor. Sources resolve relative to this file. Optional product fields are id, name and version. Set core to require a specific kit version. Add more source directories to extensions. Optional defaults.protocols and defaults.contracts map names to provider IDs. Use consumes entries such as `{"contract":"vendor.search","version":1}` to select a service declaring implements and version. Use a string such as `"vendor.search"` for an exact service ID.

```json
{"product":{"id":"com.example.vendor","name":"Vendor","version":"1.0.0"},"extensions":["vendor"],"defaults":{"layout":"vendor:vendor"}}
```

```sh
studio distribution dev distribution.json
studio distribution build distribution.json --sign-key ../private.pem --output release
studio distribution verify release --public-key ../public.pem
studio distribution run release --public-key ../public.pem
```

Use a trusted kit to verify the release with an independently obtained Ed25519 public key before running any packaged executable. The release includes the current platform's Node executable and CLI under runtime. Development uses a temporary sandbox. Signed CLI releases run without a folder by default. The macOS app launcher adds `--desktop` to restore the last confirmed writable folder when no target is supplied. A signed app and the npm CLI can share a compatible local server. Explicit ports bypass automatic matching. Add -w DIR to set the current directory and --readonly for read-only access. Run only releases from a publisher you trust. The initial permissions are those in the signed manifests. The state directory is scoped to the signing key and product ID. Without a product ID it is scoped to the exact release. Use -p PORT for live CLI resource calls in detached sessions. Desktop packaging is a separate command.

## Extension resources

Use the optional `"skill": "skill/SKILL.md"` in package.json. The CLI reserves the ID studio for its own guides. Use `studio extension skill studio`, `studio extension skill studio/development.md`, `studio extension skill studio/custom-formats.md` and `studio extension skill studio/skill.md`. Project setup adds AI discovery instructions only. Declare linked files such as skill/theme.md in resources. After enabling the extension, use `studio extension skill vendor/theme.md`. To expose a host operation, declare provides with id, command, input and output schemas, effect and expose set to ["cli","mcp"]. Add protocol and resourceOperation for URI routing. The isolated host receives a service-call request with command and payload. It has no ambient file or network access. Use `studio docs sdk --json` and `studio docs ui --json` to inspect the published interfaces.

## Shared appearance

Use contributes.slots with owner-scoped IDs. A ui.themes entry supplies light or dark semantic tokens, for example `{"slot":"ui.themes","id":"ocean","light":{"primary":"207 91% 35%"}}`. A ui.icons entry supplies paths such as `{"folder":"M2 6L22 6L22 20L2 20Z"}` in a 24-unit view box. Use the Icon component in @studio/ui with name and fallback children. A ui.fonts entry supplies role (sans or mono) and file, for example assets/body.woff2, also listed in resources. Use ui.languages for translation dictionaries. Any trusted shell can render SettingsPanel with category="appearance" or use AppearanceSettings. Use owner:id for layout, font, theme and icon choices. Trust prompts use TrustedText. Theme recipes under a component name accept bounded radius, spacing, fontSize, lineHeight and motionDuration. Example: {"slot":"ui.themes","id":"compact","recipes":{"button":{"radius":6}}}. Use data only. The selected theme applies in isolated frames.

## Resource navigation

Declare acceptsUri on a single rendered slot of a bundled view. Launch with `studio studio://vendor/add` for installed extensions or pass `--uri studio://vendor/add` to distribution run. Only the target extension receives the initial address through `useResources().initialUri()`. Never put credentials in a URI.

Add tree set to true on a project.types contribution and declare a list resource operation under the extension ID. The first URI uses the absolute project path, with each segment percent encoded. A list service returns items containing id, label, uri and optional expandable and openable flags, plus an optional nextCursor. Subsequent requests pass the cursor and the unchanged URI. An expandable node may be a group with openable set to false. Use a separate open operation for clickable nodes. Local targets use absolute studio://file addresses and the host file service rechecks access.

Views declare resource in services and read in permissions. The SDK supports `useResources().list({project: relativePath})`, `list({uri}, cursor, signal)` and `call(operation, uri, payload, signal)`. Writes require write permission. The SDK also exports toFileUri, fromFileUri and parseStudioUri.

## Isolated hosts

Use host.mjs and install esbuild in the source package. Export async execute(request, ctx) and optional activate(ctx) and deactivate(ctx). The host accepts one downstream service call level through ctx.services.call(id, payload, options). Use a service ID or a contract and version object declared in consumes. The target must be a host or registered server service with input and output schemas. Read-only access, the caller's grants and effect restrictions apply. Each request can invoke at most 32 services. The host expires after five idle seconds. Hold the instance with ctx.keepAlive(reason) and invoke the returned release function when done.

Development reloads code and assets when the source changes. A failed compilation leaves the last successful version active. Restart dev to change manifests, dependencies or distribution configuration.

## Receive local open requests

A window has an optional current directory. File operations accept absolute paths, including paths outside that directory. Relative paths require a base directory. A single file supplies its parent as the base without loading project settings. The SDK exposes fileSystem(useStudio()), parent, pathJoin, toFileUri and fromFileUri. File permissions, filters and revision checks apply to every path. Local content filters receive normalized absolute names. Remote resource filters receive the original URI.

Core owns studio://file even with zero extensions. Declare read permission. Set externalOpen to an object with page and command, for example `{"page":"vendor","command":"vendor.open"}`. Register the qualified command with useCommand in the destination view. It receives authorized file items and returns one status per item in order, using opened, focused, conflict or failed. The host checks the active provider and view instance before accepting a reply.

## External links and release updates

On macOS, `studio launcher install` declares the `studio://` scheme. When macOS sends a link to the app, it asks for confirmation and opens it read-only in the global environment. External links do not select a project environment. Keep credentials out of links.

Use an independent trusted key with `studio distribution install release --output my-app --public-key public.pem`. Specify a stable product ID in the release. Repeat with the same destination to update. Run `studio distribution run my-app --public-key public.pem` or switch back with `studio distribution rollback my-app --public-key public.pem`. The switch applies on next launch. User data stays in place and previous revisions remain on disk.

Extensions can list their exposed ordinary slots in `viewDefaults.page` and `viewDefaults.resource`. Entries accept only `slot` and optional boolean `render`. Defaults apply to declarative views without explicit render contributions.

## Installation approval and host access

Manage activation and removal for the extensions in the selected distribution. Dependency checks apply. Settings keeps the active layout. Removing the last layout requires explicit headless confirmation in the CLI. Mandatory file checks remain active when the protection view is disabled.

Review the source, permissions, digest and environment in a local terminal before installing, updating or restoring third-party packages. Approve through the selected identity provider. CLI commands display readable English output by default, including dry runs. Add `--json` for one JSON result on stdout. Interactive approval and background progress use stderr. Guide bodies and file content retain their original language. MCP always uses JSON-RPC. Credential input is hidden. The default provider uses system authentication independently of the vault. The `--yes` flag cannot replace authentication. Use `studio --safe-mode` for global verifier diagnostics. With a working distribution and access to the selected verifier, use `studio --safe-mode restore` to authenticate and restore the disabled or removed global verifier.

Use `runtime: "server"`, `server.entry` and `system.native.run` for a plugin backend that runs local tools. Git and Sitenera use the same Server Worker API as independent packages. Workers run in a separate process with the OS user's file, network and process privileges. Only approve code and dependencies you trust. Studio denies worker execution in read-only and detached sessions and on Windows. Verified distribution workers inherit their installation trust. Project npm workers also need approval for the specific folder and build.

Set `replaces` to the original provider ID for an ordinary view with the same slot and contribution ID. Set a host service’s `visibility` to `private` to restrict it to the owner. Private services cannot be exposed to CLI, MCP or other extensions.

On macOS run `studio distribution app release --output Product.app --public-key public.pem` with an independent trusted public key to create a locally signed app including its runtime. Set `product.icon` to an icns file alongside the manifest. Signed workers run outside the application process after artifact verification. Public distribution requires platform signing and notarization.

## Workbench installation approval

In the standard writable folder workbench, only the distribution layout with the exclusive `install.approve` grant, `manage` permission and `installReview` service can handle installation. The shell sends only a pending marker. The reviewer uses a separate same-origin endpoint for one-time prompts. The builder receives neither credentials nor a verification result. A user reviews the source before building, then verifies the packaged digest and permissions. Signed products keep their own installation boundary.

## Worker execution permissions

The trusted layout needs `install.approve`, `manage`, `installReview` and `workerTrust`. Under Execution permissions, revoke a build to stop its worker and block further calls. Other sessions check the block before requests and retire running workers. Restoration requires verification and cannot grant installation or folder trust. The decision is bound to the package, source, version, permissions, execution mode and artifact digest. Distribution decisions apply across folders. Project decisions include the folder and installation scope.

## Signed provider bindings and worker contexts

Set defaults.contracts to bind a contract or group to a provider. The privacy.encryption group includes grants, secrets, encryption and decryption. Binding grants no permission or access to another vault.

Worker execute(request, ctx) receives ctx.root and ctx.signal. Request the resource service and read permission to use ctx.resources.read(relativePath) and ctx.resources.list(relativeDirectory). These return filtered editable text and revision or directory entries with name and dir. Use ctx.tasks.start(name, executable, args, cwd), ctx.tasks.stop(name) and ctx.tasks.list(). Starting a task returns after spawn, without checking whether an application server is ready. Use unique task names and collect readiness separately. Processes in the host's process group are stopped on retirement. Detached processes are outside this guarantee.

## Product server modules

Only the publisher builds server modules into an executable. They run with the product's OS privileges. Review every module before signing. A folder, development preview or ordinary extension install cannot supply one.

Create a UI with `studio extension create shell --ui` and an owner with `studio extension create backend --standalone`. Use this distribution.json.

```json
{"extensions":["shell","backend"],"servers":["backend"]}
```

Publish backend.lookup in backend/package.json with kind service, version 1, selection single, effect pure, permissions [], object input and string output. Declare a matching provides entry with id lookup, command lookup, runtime server and implements backend.lookup. In shell/package.json add `"consumes":[{"contract":"backend.lookup","version":1}]`. Call `useExtensionServices().callContract("backend.lookup",1,{})`.

Create backend/server.mjs as an ESM entry. List extra relative runtime files in package.json studio.serverFiles. To bundle a source entry instead, set studio.serverEntry and optionally studio.serverServices (execute handler) and install esbuild as a devDependency. Never put secrets in a release.

```js
export function execute(command, payload, context) {
  if (command !== 'lookup') throw Error('INVALID_INPUT')
  return 'ready'
}
```

An optional `activate({root,home,readonly})` returns filters and an optional dispose function. Each filter has a slot, optional order and synchronous match(path). file.reference requires suffix, limit, encode(reference) and decode(data). Other filters implement apply(path,value,context). Use file.guard, file.reference, file.afterRead, file.beforeWrite, file.beforeImport or file.beforeExport. Protect every applicable path. A text preview filter alone cannot implement encryption. Filters stay installed across view changes.

For local extension installation, set `verifier` to one of the server IDs. It must export `capabilities`. Its `verify(request)` must authenticate the user and confirm the requested operation before returning `{digest,challenge}`. Throw on rejection. The prompt hides input by default; pass `{ echo: true }` as its second argument only for non-sensitive confirmations. Use only a trusted product CLI. Never let an installation candidate collect credentials.

Build and verify with the independent kit. Verify the publisher key separately. Only then start the product with its own runtime. Rebuild and re-sign to change server code. A normal extension development preview cannot run it.

```sh
studio distribution build distribution.json --sign-key ../private.pem
studio distribution verify release --public-key ../public.pem
release/runtime/node release/runtime/packages/cli/index.mjs distribution run release --public-key ../public.pem
```

For stateful calls, activate can return invoke(command, payload, caller), reconcile(active) and dispose(). An execute handler may return context.invoke() to reach the current instance. Studio supplies caller.id, generation, permissions and installation namespace. Use these values for authorization. The payload cannot select the caller. Nested calls cannot access this bridge. Reconcile receives active IDs and generations. Dispose must release sessions, listeners and tasks.

## Local folders and shortcuts

An externalOpen receiver handles approved UI open requests. Select one with defaults.fileOpener when several exist. Extensions can host projects and custom URIs. The file protocol is reserved by Core.

Core manages shortcut registration, scope, both columns, conflicts and dispatch. Contribute keybindings and register handlers with `useKeybinding`. Build settings with `editMapping` and `shortcutConflicts`. Shared edits require `keybindings.settings.write`. A cross-extension global launcher needs the receiver's explicit `publicLauncher` declaration.

## View grants and embedded pages

The verified product assigns rights to compiled views in `defaults.viewGrants`, for example
`{"shell":["commands.send"],"reader":["commands.receive","protection.viewer"]}`.
A custom distribution must be signed. A view manifest, a matching ID, a preview or a replacement cannot grant itself rights.
Active views can receive shortcut hints and activity signals, follow resource links and request browser clipboard writes by default. Shared state, unrestricted cross-frame commands and trusted activity reporting still require distribution grants.
Each of `protection.filter` and `protection.viewer` has at most one owner. They select the protected view and the read-only Blob recipient. Neither authorizes decryption by AI or installs server code.
A product server module can return `endpoint`, a positive byte limit `requestLimit` and `handle(files, body, upload, call)` from `activate`. Only its active view can use that private endpoint through `requestProvider`.

Choose CX for the infinite canvas and task board. Group and connect materials on the canvas and track work on the board. Use Markdown directly for a single document that only needs reading.

Keep CX mini-apps self-contained and closely tied to the text. Examples include calculators, charts and parameter demos. Keep state local and release resources on unmount. Use a browser-ready `index.html` for complex presentations. Build a standalone app for tools that need a backend, process management, persistent connections or a long-running game or debugger. Link to the app from the document. Avoid adding a cross-origin bridge, a dedicated plugin or a Studio startup dependency just to embed a tool.

### Automatic embed runtime

Web Preview loads the public runtime before the compiled entry. For another application you control, serve the JavaScript returned by `embedRuntimeScript()` from `@studio/sdk/server` under your existing script policy, before application code. A browser bundle can instead call `installEmbedRuntime()` from `@studio/sdk/dom` once. Do not rewrite user files, inject into unrelated sites or weaken CSP. `StudioEmbed` negotiates with participating pages by default. Set `runtime="off"` for passive content.

A nested document can delegate to a particular child without writing message listeners.

```html
<iframe src="https://picker.example/app" data-studio-origin="https://picker.example"
  data-studio-capabilities="choose notice" data-studio-environment></iframe>
```

Load the runtime in each participating document. Inspect `window.studioEmbed?.state`, subscribe with `useEmbedRuntime()` in React or read `getEmbedRuntime()?.state` in DOM code. Wait for `available` before using `window.studioEmbed.ui`. The capability list is the intersection across boundaries. Set `environment` on the host and opt in at each hop to expose theme and locale as hints. The application chooses how to apply them.

For standalone React apps mount one `OverlayHost` for local structured requests. `useNotice`, `ActionTooltip`, flat enabled `MoreMenu` choices and simple non-destructive text `ConfirmDialog` with the standard Confirm action support delegation. Rich forms, custom actions and nested menus stay local. Use a declared view for a separate full application surface. Never use these presentation results for trusted authorization.

Compiled views can embed HTTP(S) pages. The page keeps its own origin and receives no Studio session. Its own framing policy still applies. Only open trusted documents, as they can initiate network requests.

### Independent distribution builds

Use the same `studio distribution build distribution.json --sign-key /path/to/private.pem` for any vendor. The default build emits its composition at `dist/distribution.json` with precompiled views (`studio.compiled`, `studio.chunks`) and staged services (`serverRoot`). Use source directories for a custom composition. Only sign reviewed inputs. Server entries run with process privileges.

Run npm ci per extension with its lockfile on the target platform. The builder copies installed dependencies and available optional dependencies into each server's private node_modules, including nested versions. Use devDependencies for build tools and dependencies for runtime compilers. List extra server assets in studio.serverFiles as relative file paths. Missing required packages or linked inputs fail the build. Project imports such as three resolve from the document project. Core ships neither the MDX compiler nor Three.js.

### Complete example

When examples/independent is included, add the installed kit's node_modules/.bin directory to PATH. From an empty product directory, run the commands below using absolute paths for KIT and KEYS. Use a separate, private KEYS directory. Choose a new output path for every build.

```sh
node "$KIT/examples/independent/create.mjs"
npm install --prefix shell
npm install --prefix backend
npm run typecheck --prefix shell
npm run typecheck --prefix backend
openssl genpkey -algorithm ED25519 -out "$KEYS/private.pem"
openssl pkey -in "$KEYS/private.pem" -pubout -out "$KEYS/public.pem"
studio distribution build distribution.json --sign-key "$KEYS/private.pem"
studio distribution verify release --public-key "$KEYS/public.pem"
mkdir -p work/Model.cx
cp "$KIT/examples/independent/"{index.mdx,Scene.tsx} work/Model.cx/
npm install --prefix work three react react-dom
release/runtime/node release/runtime/packages/cli/index.mjs distribution run release --public-key "$KEYS/public.pem" -w work
```

For offline commands, declare server.commands in package.json and export each named function from the server entry. From a local terminal use the verified runtime CLI with `distribution command release backend diagnose --public-key "$KEYS/public.pem"`. The sample reader blocks fictional .private files. It does not encrypt them.

### Building a product from source extensions

Each extension is a standalone npm project with its own lockfile. Set package.json studio.type to plugin and declare its ID in studio.id. Use the same source builder for every publisher. The optional studio.registration flag derives slots from the default export of the view entry, enables split chunks and translation of known UI literals, and expands capabilities.mjs during a trusted build. If local copies are absent, Studio uses TypeScript and esbuild from the bundled or prepared toolchain. To generate scoped utilities set studio.styles to a relative folder such as src and install tailwindcss and @tailwindcss/cli 4 as development dependencies.

Use @studio/sdk/server for publisher server modules. Start a signed product with its verified runtime CLI. The -w target may be a file or directory. Use --uri with a studio:// address for external requests. A single file sets the base directory to its parent. Select a running instance with -p PORT for extension list, info, resolve and skill. A product member can be disabled, enabled or uninstalled by the same instance using -p PORT. Signed members keep their original bytes and record removal in the publisher profile. Re-enable to restore them. Use --safe-mode with --public-key on the packaged runtime to check its verifier and add restore for terminal recovery.

## Overlays across views

A replacement layout mounts one `OverlayHost`, its `PromptHost`, the notification host and the declared overlay slot. In the default layout, declare `layout.open-settings` to open preferences. Pass `{fileRule: 'hiddenFiles'}` to focus a file rule. Unknown fields are rejected. The action does not change settings.

All callers of `GlobalPrompt`, including bundled plugins, declare the provider action in `studio.consumes` (default `layout.show-prompt`). The host supplies the caller identity. Command grants cannot replace this declaration. Only the provider opens an external HTTP(S) link after confirmation.

The framework connects registered views. Use local `Modal`, `Sheet`, `ConfirmDialog` and menus for interactions within a view. Use `GlobalPrompt` for workbench decisions. Pair `useOverlayLauncher` with `useOverlayForm` in a same-plugin `layout.overlay` view for complex forms. Give nested forms separate actions. Each form accepts one request at a time and rejects overlap with `VIEW_BUSY`. Closing a child preserves the parent draft.

Place the trigger and panel in separate views of the same plugin. Declare the panel in `layout.overlay` with `surface: "overlay"` and `render: true`. Pair them by a plugin-qualified name. No command grants are required. The framework maps coordinates across frames including scrolling, borders and positive axis-aligned scaling. Removing the anchor or moving it outside the viewport closes the panel.

```tsx
import { useWorkbenchPopover } from '@studio/sdk/react'
import { Button, WorkbenchPopover } from '@studio/ui'

function Trigger() {
  const open = useWorkbenchPopover('example.details')
  return <Button onClick={e => open(e.currentTarget)}>Details</Button>
}

function Panel() {
  return <WorkbenchPopover command="example.details" label="Details">
    {close => <Button onClick={close}>Close</Button>}
  </WorkbenchPopover>
}
```

Independent applications opt in. Import `StudioEmbed` from `@studio/sdk/react` with an exact HTTP(S) origin and minimal capabilities. DOM hosts call `bindStudioEmbed(frame, origin, capabilities)` and invoke its disposer on unmount. Each independent boundary must opt in. Only capabilities allowed at every hop pass through. Do not enable this for arbitrary websites, opaque sandboxes or verification screens.

```tsx
<StudioEmbed title="Palette" src="https://app.example/palette"
  origin="https://app.example" capabilities={['notice', 'choose']} />
```

### Automatic embed runtime

Web Preview loads the public runtime before the compiled entry. For another application you control, serve the JavaScript returned by `embedRuntimeScript()` from `@studio/sdk/server` under your existing script policy, before application code. A browser bundle can instead call `installEmbedRuntime()` from `@studio/sdk/dom` once. Do not rewrite user files, inject into unrelated sites or weaken CSP. `StudioEmbed` negotiates with participating pages by default. Set `runtime="off"` for passive content.

A nested document can delegate to a particular child without writing message listeners.

```html
<iframe src="https://picker.example/app" data-studio-origin="https://picker.example"
  data-studio-capabilities="choose notice" data-studio-environment></iframe>
```

Load the runtime in each participating document. Inspect `window.studioEmbed?.state`, subscribe with `useEmbedRuntime()` in React or read `getEmbedRuntime()?.state` in DOM code. Wait for `available` before using `window.studioEmbed.ui`. The capability list is the intersection across boundaries. Set `environment` on the host and opt in at each hop to expose theme and locale as hints. The application chooses how to apply them.

For standalone React apps mount one `OverlayHost` for local structured requests. `useNotice`, `ActionTooltip`, flat enabled `MoreMenu` choices and simple non-destructive text `ConfirmDialog` with the standard Confirm action support delegation. Rich forms, custom actions and nested menus stay local. Use a declared view for a separate full application surface. Never use these presentation results for trusted authorization. For an explicit connection the following lower-level API remains available.

```ts
import { connectStudio } from '@studio/sdk/dom'
const ui = connectStudio()
const index = await ui.choose(trigger, 'Color', ['Blue', 'Green'])
if (index !== null) await ui.notice('Selected')
```

Pass an exact parent origin to `connectStudio` if automatic detection is unavailable. Choices resolve to a zero-based index or `null` on cancellation. `confirm(text, signal?)` returns a boolean. Abort the signal to close `hint(element, text, signal)`. Send display-safe text only. Handle `PERMISSION_DENIED`, `VIEW_UNAVAILABLE`, `INVALID_INPUT` and `VIEW_BUSY`. Keep local interactions available outside Studio. Never treat refusal or timeout as consent. The interface transfers no files, commands, grants, HTML or scripts.

For two-way communication with your own preview document use `usePreviewChannel` from `@studio/sdk/react`. Call `open(event.currentTarget)` on iframe load and use `send` for application data. DOM hosts use `openPreviewChannel` from `@studio/sdk/dom` and call `close()` on disposal. Preview scripts use `connectPreview`. Specify the exact HTTP(S) origin. Only isolated data HTML or sandboxed srcdoc may omit it. Remount when replacing opaque content. Channels grant no workbench authority. Validate application messages and permissions in the plugin.

### Server entry and file contracts

The generated types/sdk/server.d.ts defines ServerModule, ServiceContext, ProviderFiles and Filter. Set studio.serverEntry to server.ts to bundle the entry. The CLI resolves @studio/sdk/server at build time. Export named functions. For a separate execute implementation use studio.serverServices. Example for a module in the signed servers list:

```ts
import { defineServer } from '@studio/sdk/server'

export const { activate } = defineServer({
  activate({ readonly }) {
    return {
      endpoint: '/vendor-info',
      requestLimit: 2048,
      handle(files, body) {
        const { path } = JSON.parse(new TextDecoder().decode(body))
        return { revision: files.stamp(path), readonly }
      }
    }
  }
})
```

The active owning view calls requestProvider with the endpoint and a JSON body. Set uploadHeader and uploadLimit together to accept binary bodies. A declared consumer can call another server service via the fourth handle argument with ID, payload and integer version. execute receives a narrower service context. Use context.invoke() for the stateful provider, reconcile for active owners and dispose for teardown. Do not expose credentials in responses or events. read returns filtered text. Use snapshot(path, limit, false, false) for bounded read-only bytes. Apply file.beforeExport before sending binary data. Partial reads require partial and guardsPartial support. Streaming exports require chunkSafe and must preserve length. File guards stay active if a view is disabled.

A project directory can declare portable with extension, entry, entryExtensions, metadata and includeHidden. For example:

```json
{"portable":{"extension":".vendor","entry":"index.mdx","metadata":{"file":"project.json","entryField":"entry"},"entryExtensions":[".mdx"],"includeHidden":[".board.json"]}}
```

Only a signed server owner can include hidden JSON files. Declare project.types and resource.views slot contributions separately for discovery and display. Use pack and unpack with read and write permissions for exchange. The sample in examples/independent demonstrates a custom compiler, keyboard command, filter, private channel and service call.

In package.json, declare `skill` for on-demand reading. Add `"proactiveSkill": true` to offer a separate switch in AI skills. The user decides whether to include the summary in project instructions.

Use a single-line description in the YAML front matter of SKILL.md, up to 200 characters without controls, backticks or angle brackets. Guides without an eligible summary remain readable. Layouts with manage access use `connectDiscovery` with action inspect for the catalog and managed block, dismiss for local refusal, preview with id and enabled, then apply with the same fields, token and confirmed set to true. The server rechecks the file version and proposed content. Fetch guide bodies on demand with `skillText`.

## Command reference

```text
studio host list | use | remove
studio client list | use | start | enable | disable | revoke
studio trust list | revoke
studio open
studio status
studio doctor
studio update
studio extension toolchain | store | list | info | skill | resolve | call | run | install | update | enable | disable | uninstall | rollback | create | dev | build | verify | pack | deploy
studio file stat | list | read | write
studio docs sdk | ui | interfaces | contracts | slots | services | actions | events | contexts | commands | keybindings | settings | service | action | event | context | types
studio install
studio i
studio rm
studio plugin search
studio uninstall
studio link
studio list
studio info
studio search
studio enable
studio disable
studio run
studio resolve
studio contract list | info | providers | bind
studio distribution dev | build | verify | run | install | rollback | app | command
studio mcp
studio launcher start | install | uninstall | status | list | add | remove | open | rename | move | startup | settings
studio proxy add | list | remove | resolve | open
studio preview open | list | resolve
```

## Text ranges

`@studio/sdk` · `@studio/sdk/server` · `parseResourceRange(uri)` · `formatResourceRange(uri, range)` · `readTextRange(text, range)` · `replaceTextRange(text, range, replacement)`

For local files, read only the requested range. `#L25` selects one line, `#L25-L48` includes both lines and `#L25C5-L48C12` uses one-based UTF-16 columns with an exclusive end. Run `studio file read URI --json`. Verify the selection. If asked to edit, pipe only the replacement to `studio file write URI --revision TOKEN` using the identical quoted URI and its returned revision. Empty input deletes the selection. Use printf for exact text. Reread on conflicts. Never drop the fragment or retry a denied edit as a full write. Other providers own their fragments.

CLI, MCP `studio.call` and view `useResources().call` share the file service. Use `read` for `text` and `revision`, then `write` with `payload.text` and `payload.revision`. A revision binds the original URI and the entire file. Writes return the updated range, URI and revision. Line reads exclude the final separator. A nonempty line replacement retains separation from the next line. Empty input deletes the line. A column range may cross lines but cannot split surrogate pairs. Read-only state, unsaved drafts, version conflicts and failed privacy checks block writes.

Files over 4 MiB use bounded UTF-8 scans and full-file version checks. Selection and replacement each have a 4 MiB limit. Each matching read filter and, for writes, each write filter must provide `createRangeGuard(path)` returning a fresh synchronous validator. Every chunk and final flush must return true. Transformations or rules that cannot be validated safely stop the operation. The default privacy extension rejects large structured formats, custom rules and unsupported long records.


Choose D at the first interactive folder prompt, or enable Trust local plugin builds in the workbench guide preview. Y enables the guide alone. Workbench settings support parent directory grants for local plugin builds. Local builds run with your OS privileges. Trust only reviewed locations. A folder decision overrides inherited trust. Workers, global packages and third-party packages still need review. Trust does not unlock private data.

A distribution server may expose a project service to CLI and MCP with a required relative project field and read or write effect. The host verifies active ownership, project paths, schemas and read-only mode. An untrusted folder cannot use these services. Resource views may set `data-studio-check` to pending, ready or failed after loading their own data. A visible view alone does not verify behavior. A read-only `verify-resource` service can add diagnostics on explicit verification.

CX directories open on the infinite canvas with a task board. The first visit fits the nodes. Later visits restore the saved position and zoom. Never nest a CX directory inside another CX, even through intermediate folders. Keep one shared layout. Place an MX directory on the canvas as a File node with `props.src` set to `./Manual.mx`.

In `Manual.mx/`, save one ordinary file per language, such as `en.md` and `zh-CN.mdx`. Edit these files directly with relative links. No manifest or asset folder is required. MX uses the local selection, then the interface locale, a compatible language and script, or the first readable language file by name. Only directories use the CX and MX project types.

## Plugin contracts

Declare versioned contracts under `studio.contracts` in package.json. IDs use the plugin ID as the default namespace. A contract package can declare `studio.contractNamespace` explicitly. The publisher may be a data-only plugin. Run `studio docs contracts --json` to discover schemas. A provider adds a public provides entry with implements, matching version, kind, effect, permissions, input and output. A consumer declares the contract object in consumes and requests the required permissions separately. Use a string only to target a specific service.

```json
{
  "contracts": [{
    "id": "wordkit.clean", "version": 1, "selection": "single",
    "kind": "service", "effect": "pure", "permissions": [],
    "input": {"type":"string"}, "output": {"type":"string"}
  }]
}
```

```json
{
  "provides": [{
    "id": "clean", "command": "clean", "implements": "wordkit.clean", "version": 1,
    "kind": "service", "effect": "pure", "permissions": [],
    "input": {"type":"string"}, "output": {"type":"string"}
  }]
}
```

Declare `"consumes":[{"contract":"wordkit.clean","version":1}]`. In a view call `useExtensionServices().callContract("wordkit.clean", 1, text)`. In a host call `ctx.services.call({contract:"wordkit.clean",version:1}, text)`. For a mounted action use `useExtensionActions().run({contract:"privacy.open-redaction",version:1}, {path})` with read and privacy.dialogs.run.

- single requires one matching provider or a binding. In Settings → Plugin contracts choose a provider or reset to Default. Distribution defaults.contracts maps an ID or group to a provider. A publisher can set defaultProvider to its own ID. A missing selected provider stops the call.
- multiple returns an array of records containing provider and value in ascending provider ID order. pipeline passes each result to the next provider in that order and requires identical input and output schemas. Both modes accept only pure services without requested permissions. Errors stop execution.
- group binds all member operations together for the same version. A provider must implement every member. Actions require single. A project contract uses kind resource and an object schema. A project.types contribution supplies resourceCapabilities keyed by contract ID, with version and options. Only validated options appear in item.resourceCapabilities.
- Privacy publishes privacy.resource and a linked privacy.encryption group. Changing a binding does not transfer existing keys or grants. Restore the original provider to read its SDK records. Protected filters and private endpoints require a trusted build or an approved host provider.

Run `node packages/cli/index.mjs distribution verify examples/contracts/distribution.json --json` in the Studio repository to verify the independent example.

## Choosing a distribution client

The minimal preset contains no plugins. The default preset selects the browser workbench. The desktop preset adds clients and a defaultClient. Only the trusted packaging kit selects the integration used in a signed product. A personal `stu client use ID` preference applies to `stu client start`.

For a native window, declare studio.client in the client package. The distribution integration exports createClient(product, sdk) and productLauncher(stage, product, prepare, icon). Before signing, call prepare(resources) once under the staging directory. The packaging kit and signed runtime must name the same default client. Run the verified embedded CLI with `distribution run RELEASE --desktop --public-key KEY`. Implement openSession(session) on the returned client to deliver `await sdk.launchUrl(session, 'window')` over a private channel. Do not persist the ticket.

In the Studio checkout, `npm run test:mac:orbit` builds an independent Swift and WebKit application and checks installation, authenticated view requests and standalone restart. Its temporary release key and ad hoc code signature are for local tests only.

## Preview project modules

Run `stu .` first. Use `stu proxy list` in the same directory. Start project services separately with `npm run dev`. Preview uses project dependencies and never installs them.

Use `stu preview open index.html` for an executable preview. Keep the static viewer for untrusted HTML. Use relative imports in MDX and module scripts in HTML. Install matching React and React DOM (18+) in the project. Standalone notes use the bundled document runtime. For custom builds use the external development server.

```json
{"studio":{"config":{"web-preview":{"service":"demo"},"proxy":{"routes":{"demo":{"target":"http://127.0.0.1:5173","mounts":["/api/"]}}}}}}
```

Approve only trusted project code. All pages sharing this origin can access its mounted services. Temporary routes use `stu proxy add demo http://127.0.0.1:5173` and `stu proxy remove demo`. Removing a route leaves the upstream running.

## SDK entry points and npm server workers

Import file APIs, request, call, subscribe and whileVisible from `@studio/sdk` or `@studio/sdk/core`. For a framework-independent view use `studio.adapter` set to `dom`, declare renderable `contributes.slots` and export a default array of entries with slot, id and mount(element, context). The context includes props, state, sdk and an AbortSignal. Return optional update(props, state), suspend(), resume() and dispose() methods. See `@studio/sdk/dom` for types. React hooks and components use `@studio/sdk/react`. The shell can use React independently of the project.

Install a reviewed package with `stu install PACKAGE`, or run `npm install -D --ignore-scripts PACKAGE` and list its package name in package.json under studio.plugins. Use a unique plugin ID and a package name resolved in node_modules. Declare studio.runtime as server, include system.native.run in permissions and add read for file access. Set server.entry to a top-level .mjs file. Declare server.exports, optional server.namespace and server.cli, and an optional private server.endpoint matching /ID. Declare slots directly. Use `ActivateWorker` from `@studio/sdk/server` for the named activate export. Return host for routes and management, invoke for public services and handle for the private endpoint. Await service results across process boundaries.

Launch `stu .` in a local terminal. Review folder trust and each server build before choosing persistent approval, one session or cancel. Approval is scoped to the project, package, version, compiled content, permissions and installation scope. Unapproved packages stay inactive. Workers run with the user's OS privileges in separate processes. This provides lifecycle isolation, not a security sandbox. Run `stu trust revoke .` and restart to withdraw grants. Use stu host for user-approved in-process providers.

In a disposable profile disable proxy and web-preview with `stu extension disable proxy` and `stu extension disable web-preview`. The source examples in examples/npm/harbor and examples/npm/lantern implement the same CLI namespaces with distinct IDs. Configure studio.config.harbor.routes and studio.config.lantern.service. Run `node --test tests/e2e/npm-servers.test.mjs` after building to test both npm archives in a temporary project.

Create a DOM plugin with `stu extension create sample --dom`. The generated TypeScript project includes only the neutral SDK and server declarations. Run `stu extension build sample` with no React installation. Choose `--ui` for the React starter. Inspect module names with `stu docs sdk mountView --json`.

A worker can declare server.requestLimit in bytes and the pair server.uploadHeader and server.uploadLimit for its private endpoint. The handle(files, body, upload, call) callback can call services on behalf of the authenticated view only during that request. The host supplies caller metadata to invoke and sends active IDs and generations to reconcile. Use a reviewed host provider for synchronous filters, primary storage or identity verification. Workers use read-only file helpers, explicit contracts and routed services. OS permissions still apply.

## User-selected host providers

Use an ordinary npm package with `studio.runtime` set to `host`, permissions `system.native.run` and `system.host.run`, and a top-level ESM file in `studio.server.entry`. Review all dependencies first. Host code runs with the user's full process privileges across projects. Folder trust cannot enable it. Keep ordinary workers on `runtime: server`.

The repository examples are for a disposable account. Pack examples/npm/grove, veil and keygate with npm pack. Install the three tarballs together using `npm install --prefix "$HOME/.studio" --ignore-scripts` followed by their paths. Run `node "$HOME/.studio/node_modules/studio-demo-keygate/enroll.mjs"` from a local terminal to enroll a separate test passphrase. Never use production notes with the sample filter. It only masks sample fields and rejects protected writes. No keys, mappings or vault data are migrated.

```text
stu host use studio-demo-grove studio-demo-veil studio-demo-keygate
stu host list
stu host remove grove veil keygate
```

The previous verifier approves the whole change. Optional prepareHost() runs after approval and before the profile is committed. Restart sessions after changes. A compiled snapshot remains selected across npm updates and removal. Repeat use for updates or remove by plugin ID before uninstalling. Back up ~/.studio-trust securely. Restore a damaged approved snapshot from a trusted backup, never disable checks to recover access.

- Set server.replaces to the displaced ID. server.after lists required IDs. server.needs lists contract and integer version pairs requiring one provider. Cycles, missing dependencies and conflicts stop activation.
- For server.filesystem set to file, return storage(context) from activate. Start with context.local(driver) for a Node-compatible driver. Keep all port methods when decorating it, including ranges, previews, revisions, search and streaming. An optional filesystem(port) adapts the six public operations. Async middleware runs before in ascending order and after in reverse. It covers the service API. Internal calls use the storage port directly.
- With server.filters enabled, supply synchronous file.guard, file.afterRead, file.beforeWrite, file.beforeImport and file.beforeExport filters. Use file.reference for reference formats. Throw to stop an operation. A custom storage implementation must enforce the filters itself.
- With server.verifier enabled, export capabilities and verify. Authenticate the user before returning the received challenge and digest. Never store plaintext or accept a candidate as its own approver.

## Authentication providers

Studio requests authentication for sensitive operations. Opening a regular folder does not initialize credentials. In Settings → Workbench → Authorization, select a method or reconfigure the current password. This applies across projects. Changing the method verifies the current one first. Switching back also verifies the operating system. Studio never asks for an OS password in a web form or terminal prompt.

- macOS uses LocalAuthentication. The system chooses Touch ID, Apple Watch or the account password.
- Windows 11 uses Windows Hello through the desktop window API. Windows PowerShell and a configured Hello method are required. A device PIN is supported where configured.
- On Linux, an administrator can review and install the supplied dist/providers/authorization/ai.yaocore.studio.policy under /usr/share/polkit-1/actions/. Use an active session with a Polkit agent and pkaction and pkcheck. The policy uses auth_self without a cached grant. It does not grant root access. No policy is installed automatically.

When no system method is available at initial setup, enter and confirm a separate Studio password of at least 12 characters locally. A salted scrypt verifier is stored under ~/.studio/authorization. Once selected, an unavailable method, cancellation or an invalid answer stops the request. Restore access to the selected provider before retrying. Do not send credentials to an agent. Vault access, encryption keys and recovery codes remain separate. Revoking trust and changing authentication are separate actions.

### Verifier contract

Select one reviewer using server.verifier on an approved host package or the verifier field of a trusted distribution. The previous verifier approves provider changes. Export both functions from the server entry.

- capabilities(options) returns method, available, interaction and methods. Each method provides id, title and available. Use an empty array for providers without configurable methods. Only public metadata reaches the settings UI. An optional revision binds verification to the selected state.
- verify(request) receives action, scope, root, permissions, details, capability, challenge, digest, prompt, signal and valid. A method is included for a settings change. Recheck the current method before saving, call valid immediately before committing, respect cancellation and throw on failure. A successful response must echo exactly the supplied challenge and digest after authenticating the user.
- For interaction prompt use the hidden prompt callback. Pass a repeat label when enrolling a new password. For system or external the workbench first confirms the reviewed plan and the provider then performs its own identity check without a password field. CLI, launcher and browser approvals use the same verifier. Keep credentials outside project manifests, logs, receipts and command arguments.

## ResourceView · CX / MX

A CX folder needs only index.json. Use File nodes for optional content. MX selects a readable language file and delegates it to the active viewer. The language selector shares the file toolbar. Switching back to automatic selection clears the local override. Relative links and writes use the actual Markdown or MDX path. Neither plugin requires the other.

For an independent folder viewer, register project.types and resource.views. Declare viewerCapabilities.embed only for safe embedding. Pass the real listed child and the parent Item to ResourceView as item and container. Pass presentation with resource, title, instanceId, mode and selector (label, value, options) plus onSelectOption. A viewer declaring inlineToolbar displays the selector and calls returnViewResult after resolving any unsaved changes. Otherwise provide a local selector. Never bypass read-only, guarded or blocked flags. See tests/fixtures/variant-view.

Set `search.projects` to true to include direct child projects with their own declarative search rules. Plain folders remain outside this delegation. For one-level privacy delegation, the parent declares `includeOptedInChildren` and the child declares `allowInParent` under `privacy.resource` options. Both flags must be true for this route. The child's rules alone govern its files.

A custom preview slot can pass `forwardResourceLinks` and the actual child `item` within a ResourceLink provider. The child calls `useResourceLink()` from a user gesture. The host derives the source path from its own item, checks frame origin and access, and rejects blocked, guarded or filtered sources. Resource views forward links automatically. Declare `viewerCapabilities.embed` as false to require a separate view for a file or folder. To replace Markdown rendering alone, contribute to `file.preview` with a matching file extension.

For source editing, register a resource viewer with role `editor` and `viewerCapabilities.edit`. An eligible preferred editor takes priority. Use `returnViewResult('return-to-preview')` after saving to exit the embedded editor. Set `viewerCapabilities.text` for text comparison through filtered reads. This flag grants no file access.

## Resource services in a Server Worker

A single package can declare a view, slots and `server.entry`. Export `activate` using the `ActivateWorker` type from `@studio/sdk/server`. Return `execute(request, ctx)` for services that omit the service-level runtime. Declare input and output schemas, a read, write or pure effect, and private visibility for owner-only calls. Use `invoke` for services explicitly marked `runtime: "server"`. Distribution builders must keep workers out of the in-process `servers` list.

The host supplies `WorkerRequestContext` for one request. With the resource service and read permission, use `ctx.resources.read`, `list`, `previewText` and `previewFile`. Write operations also require write permission for `checkWrites`, `savedBytes` and `verifySaved`. Use the snapshot revision to detect concurrent edits. Pass `signal` and `onProgress` for long reads. Use `ctx.project` for owned project operations and `ctx.services.call` for declared dependencies. Missing providers, stale revisions and denied calls must stop the operation. Never retry through direct disk access.

Project mounts use Server Worker processes. Declare `mount.entry` as a relative .mjs path and request `read` and `system.native.run`. Add `write` for writable resources. Export `mount` using the `WorkerMount` type from `@studio/sdk/server`. The host reviews the compiled package separately from folder trust. A changed build requires a new grant. Closing a mount retires the process. Read-only and detached sessions do not start these workers.

Declare `service.lease` version 1 in `consumes`. In a write operation with read, write and `system.native.run` grants, call `ctx.services.call({ contract: 'service.lease', version: 1 }, { session, active, routes })`. The selected proxy owns the routes. Use a random UUID per session, an array of active names and an array of `{ name, path, port, publicHost }` entries. The result contains `{ name, url }` entries. Renew with `{ session, active }` and close with `{ session, active: [], release: true }`. The host supplies caller identity. If the provider disappears, discard leased origins. Never forward credentials to a replacement automatically.

Request-only workers start on demand. Observe `ctx.signal` and release sessions in `dispose()`. Disabling or replacing the owner retires the worker and its process group. Detached children are outside that guarantee.
