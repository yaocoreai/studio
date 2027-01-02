# Studio developer kit

Desktop Studio includes Node.js, React, React DOM, TypeScript, esbuild and SDK declarations. No system Node.js check is needed there. The npm edition installs build tools only on request. Check `studio extension toolchain --dry-run --json`. If the status is `missing`, run `studio extension toolchain` once from a trusted directory. This downloads pinned tools from your configured npm registry into a shared user cache without modifying the project. Existing project dependencies take precedence. Install extra libraries locally.

For the npm edition, check `node --version` and `npm --version` before starting Studio. For an on-demand standalone build, check them before preparing missing tools. If either command is missing or Node.js is older than 24, we recommend installing [Node.js 24 or later with npm](https://nodejs.org/). Reopen the terminal and repeat both checks. If detection still fails, check PATH.

In distribution.json, set `"toolchain": "bundled"` (default) for offline development or `"toolchain": "on-demand"` for a smaller runtime. Both include the SDK. The status is `bundled` for built-in tools and `ready` for a prepared cache. When building a bundled distribution from the npm edition, prepare the tools first.

Use Node.js 24. Run `node packages/cli/index.mjs` in place of `studio` if the CLI is not on PATH. Run commands in a new directory. Keep signing keys outside it.

<!-- philosophy -->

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

<!-- include distribution | Develop plugins with the installed runtime -->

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

<!-- include distribution | External links and release updates -->

## Installation approval and host access

Manage activation and removal for the extensions in the selected distribution. Dependency checks apply. Settings keeps the active layout. Removing the last layout requires explicit headless confirmation in the CLI. Mandatory file checks remain active when the protection view is disabled.

Review the source, permissions, digest and environment in a local terminal before installing, updating or restoring third-party packages. Approve through the selected identity provider. CLI commands display readable English output by default, including dry runs. Add `--json` for one JSON result on stdout. Interactive approval and background progress use stderr. Guide bodies and file content retain their original language. MCP always uses JSON-RPC. Credential input is hidden. The default provider uses system authentication independently of the vault. The `--yes` flag cannot replace authentication. Use `studio --safe-mode` for global verifier diagnostics. With a working distribution and access to the selected verifier, use `studio --safe-mode restore` to authenticate and restore the disabled or removed global verifier.

Use `runtime: "server"`, `server.entry` and `system.native.run` for a plugin backend that runs local tools. Git and Sitenera use the same Server Worker API as independent packages. Workers run in a separate process with the OS user's file, network and process privileges. Only approve code and dependencies you trust. Studio denies worker execution in read-only and detached sessions and on Windows. Verified distribution workers inherit their installation trust. Project npm workers also need approval for the specific folder and build.

Set `replaces` to the original provider ID for an ordinary view with the same slot and contribution ID. Set a host service’s `visibility` to `private` to restrict it to the owner. Private services cannot be exposed to CLI, MCP or other extensions.

On macOS run `studio distribution app release --output Product.app --public-key public.pem` with an independent trusted public key to create a locally signed app including its runtime. Set `product.icon` to an icns file alongside the manifest. Signed workers run outside the application process after artifact verification. Public distribution requires platform signing and notarization.

## Workbench installation approval

In the standard writable folder workbench, only the distribution layout with the exclusive `install.approve` grant, `manage` permission and `installReview` service can handle installation. The shell sends only a pending marker. The reviewer uses a separate same-origin endpoint for one-time prompts. The builder receives neither credentials nor a verification result. A user reviews the source before building, then verifies the packaged digest and permissions. Signed products keep their own installation boundary.

<!-- include security | Worker execution permissions -->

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

<!-- include runtime | Local folders and shortcuts -->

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

<!-- include plugin-development | Overlays across views -->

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

<!-- commands -->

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

<!-- include runtime | Preview project modules -->

<!-- include plugin-development | SDK entry points and npm server workers -->

<!-- include plugin-development | User-selected host providers -->

<!-- include plugin-development | Authentication providers -->

## ResourceView · CX / MX

A CX folder needs only index.json. Use File nodes for optional content. MX selects a readable language file and delegates it to the active viewer. The language selector shares the file toolbar. Switching back to automatic selection clears the local override. Relative links and writes use the actual Markdown or MDX path. Neither plugin requires the other.

For an independent folder viewer, register project.types and resource.views. Declare viewerCapabilities.embed only for safe embedding. Pass the real listed child and the parent Item to ResourceView as item and container. Pass presentation with resource, title, instanceId, mode and selector (label, value, options) plus onSelectOption. A viewer declaring inlineToolbar displays the selector and calls returnViewResult after resolving any unsaved changes. Otherwise provide a local selector. Never bypass read-only, guarded or blocked flags. See tests/fixtures/variant-view.

Set `search.projects` to true to include direct child projects with their own declarative search rules. Plain folders remain outside this delegation. For one-level privacy delegation, the parent declares `includeOptedInChildren` and the child declares `allowInParent` under `privacy.resource` options. Both flags must be true for this route. The child's rules alone govern its files.

A custom preview slot can pass `forwardResourceLinks` and the actual child `item` within a ResourceLink provider. The child calls `useResourceLink()` from a user gesture. The host derives the source path from its own item, checks frame origin and access, and rejects blocked, guarded or filtered sources. Resource views forward links automatically. Declare `viewerCapabilities.embed` as false to require a separate view for a file or folder. To replace Markdown rendering alone, contribute to `file.preview` with a matching file extension.

For source editing, register a resource viewer with role `editor` and `viewerCapabilities.edit`. An eligible preferred editor takes priority. Use `returnViewResult('return-to-preview')` after saving to exit the embedded editor. Set `viewerCapabilities.text` for text comparison through filtered reads. This flag grants no file access.

<!-- include runtime | Resource services in a Server Worker -->
