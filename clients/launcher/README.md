# Desktop Launcher

Use `npm run dev:desktop` for a watched desktop window. After building, use `npm run start:desktop -- -w .` to open the current folder without a watcher. [Desktop development](../../docs/testing.mx/en.md)

Desktop packages include Node.js. No separate Node.js or npm installation is required. On macOS, open the DMG and drag Studio Desktop to Applications. On Windows, run the EXE and launch from Start. On Debian or Ubuntu, open the DEB in the software installer and launch from the application menu. Remove the standalone app through the OS package manager or delete the app on macOS.

With the CLI installed, use `studio launcher install` on request to create a personal shortcut, `studio launcher status --json` to inspect it and `studio launcher uninstall` to remove it. Windows uses Start and Linux uses the XDG application menu. Window mode looks for Edge or Chrome on Windows and Chromium, Chrome or Edge on Linux. It falls back to the default browser. Use `--browser` to request the default browser directly. Linux requires xdg-utils and Zenity or KDialog. System protocol registration is available on macOS only.

Build on the target OS and CPU with Node.js 24 and the project dependencies installed. Run `npm run package:desktop` to produce an installer and SHA-256 file in `desktop-build/`. macOS requires the system compiler and signing tools. The app inside the DMG is locally signed and unnotarized. Windows requires Inno Setup 6.3 or newer. Set ISCC to the compiler path if needed. Linux requires dpkg-deb. Set NODE_LICENSE to the Node.js license file if needed. Complete platform signing and native testing before distribution.

In Desktop launcher, each project is a local directory. Click the project name or down arrow above the Explorer tree to switch projects or add an existing folder. Search appears for more than six projects. Manage projects opens Desktop launcher in Settings. Renaming a listing or removing it leaves the directory intact. Right-click empty space in the tree for root folder actions.

Open the current directory in a browser with `stu .`. Start the selected personal client with `stu client start`. The commands below address the official Launcher directly. The example uses an existing, readable directory.

```sh
stu launcher add .
stu launcher list
stu launcher startup fixed .
stu launcher start --window
```

Select a folder on first use. Use `stu launcher startup last` to restore the last folder or `stu launcher startup choose` to ask each time. Change the display name with `stu launcher rename . Notes`, move it to the top with `stu launcher move . 0` or remove only the listing with `stu launcher remove .`. Relocate missing folders in Desktop launcher settings. Save drafts before switching. The plugin stores its preferences outside the project.

Install a shortcut on request with `stu launcher install --window` or `stu launcher install --browser`. The shortcut invokes the selected personal client. Signed products use the publisher's client. Inspect with `stu launcher status --json` and uninstall the shortcut with `stu launcher uninstall`. Never share a launch URL containing a one-use ticket.

## Native client plugins

Install at user scope with `stu link -g ./my-client`. Use this package.json declaration

```json
{"name":"my-client","version":"1.0.0","studio":{"id":"my-client","type":"plugin","apiVersion":1,"client":{"entry":"index.mjs","commands":["start"]}}}
```

Select with `stu client use my-client`, run `stu client start` or `stu my-client start`. Review native code before granting user-level execution. Changes require fresh approval. `stu client revoke my-client` invalidates future launches. Disable with `stu client disable my-client`. Project packages cannot register native clients.

```js
const sdk = await import(process.env.STUDIO_CLIENT_SDK)
const session = await sdk.startSession({ id: process.env.STUDIO_CLIENT_ID }, { root: process.cwd() })
console.log(session.url)
process.once('SIGTERM', () => session.close())
```

Use clientView(directory) for a compiled view package. Pass view and request(context, message) in the first argument. Declare manage permission and clientRequest service. Only the owning view may invoke `studio.api('clientRequest', {action, navigate:true})`. Set navigate for transitions. Return `{destination, ticket}` for a target port and one-use session grant. Never persist tickets. Use layout.client, layout.overlay and settings.content for UI. Keep preferences under a per-client user data directory. The signed distribution selects its bundled integration at build time.

### Client lifecycle and distribution

Use `await sdk.launchUrl(session, 'browser')` once per authenticated tab. Pass `'window'` for WebKit. The plain session.url has no client controls. List running sessions with `await sdk.clientSessions(id)`. Check root, access mode, product and environment before reuse. The client chooses its profile string when calling startSession. Close owned sessions on exit.

The view calls `studio.api('clientRequest', {action:'next', navigate:true})`. In request(context, message), validate the action and return `sdk.navigateTo(targetSession, context)`. Keep unsaved changes in place. Only the client's compiled view can call this service. For a subscription use `studio.api('clientRequest', {watch:true, version})` and implement `watch(version, response)`. Release listeners when the response closes. The client owns all action names. See tests/e2e/client-sdk.test.mjs for a standalone implementation.

The macOS shortcut installed by the npm Launcher calls `stu client start`. Handle --browser, --window, -w PATH and confirmed studio:// targets. Open external URIs with the SDK resource option in global read-only mode. Use `stu launcher install` again to regenerate an existing shortcut. A disabled default requires explicit selection.

Signed builds use presets/desktop.json and a trusted clients/ID package. Set clients and defaultClient. The optional studio.client.integration module provides createClient(product), optional lastFolder(), productLauncher(stage, product, prepare, icon), inspectInstallation() and writeLauncher(stage, mode, cliDirectory). The installation object names platform, bundle inside Applications and output suffix. The publisher selects these hooks. User-installed plugins run in a separate process and cannot modify signed releases or update targets.

### Signed native windows

Run `npm run test:mac:orbit` on macOS with Xcode tools after building Studio. The independent Swift/AppKit example in tests/macos/orbit uses WKWebView, a dedicated package, a compiled client view and a private pipe. It installs into a temporary Applications directory, starts through the CLI, then starts directly after removing the build kit. The test uses ephemeral Ed25519 release keys and ad hoc macOS signing. It does not issue a Developer ID signature or notarize the app.

Select the same defaultClient in the packaging kit and signed runtime. The packaging hook must call prepare(resources) within the staging directory before signing. Start the embedded runtime with `distribution run RELEASE --desktop --public-key KEY`. IPC alone does not select a client. The trusted integration receives `createClient(product, sdk)` and may return an asynchronous `openSession(session)` method. Pass `await sdk.launchUrl(session, 'window')` privately to the native window. Never log tickets. Without this method Studio opens the browser. Keep WebKit network exceptions scoped to localhost and its subdomains for isolated views. Set the Swift deployment target explicitly.
