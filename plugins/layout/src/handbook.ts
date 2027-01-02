// Introductory material complements the generated SDK and live extension references.
export function handbook(l: (key: string, fallback?: string) => string) {
  return [
    [
      [
        l('Start with a folder'),
        l(
          'Studio opens files and folders directly. Dashboard shows cards, Explorer manages files and tabs, Files previews and edits, Documents manages projects, canvas and boards, Privacy protects data, and Layout provides navigation and settings.',
        ),
        'studio -w ./demo\nstudio doctor -w ./demo',
      ],
      [
        l('Browser and desktop clients'),
        l('Open a directory in the browser with stu . or start the selected desktop client with stu client start. Launcher remembers its own folders. Use project scripts or a project CLI to launch tools.'),
        'stu client list\nstu client start',
      ],
      [
        l('Contracts and providers'),
        l('Inspect the contract and its active providers before binding an implementation. A contract package can publish definitions without implementing them. A binding still requires permission.'),
        'stu .  # 1\n# 2 (same directory)\nstu status --all\nstu contract info resource.open\nstu contract providers resource.open',
      ],
      [
        l('Environments and extensions'),
        l(
          'Default startup merges personal and root project extensions. A local ID shadows the global copy even when disabled or pending approval. Select only one explicit environment. Extensions can include AI guides.',
        ),
        'studio .\nstudio . --global\nstudio . --home ./sandbox',
      ],
      [
        l('Type mappings and editing modes'),
        l(
          'Choose or reset a viewer in Settings → General → Type mappings. Open files follow the default after unsaved edits are saved. File pages show one Edit or Preview button. Disabling a plugin preserves its mapping for reactivation.',
        ),
        'studio docs slots explorer --json\nstudio docs interfaces files --json',
      ],
      [
        l('Files and project folders'),
        l(
          'Set separate defaults for files and folders with the same extension. Select a project type under New file to initialize a template. Open as folder only browses the contents.',
        ),
        'const kind = resourceKind(useStudio(), item)\n\n{"match":{"dir":false,"extensions":[".cx"]}}\n{"match":{"dir":true,"extensions":[".cx"]}}',
      ],
      [
        l('Multilingual documents'),
        l('CX restores the canvas position and zoom and includes a task board. CX can contain MX directories but cannot contain another CX. Store one Markdown or MDX file per language in MX.'),
        'Manual.mx/ → en.md · zh-CN.md · ja.mdx\nstudio extension resolve Manual.mx --json',
      ],
      [
        l('Board tasks'),
        l(
          'CX shows open tasks on the dashboard. Select the canvas name to open the canvas, the title to locate a card, or the status to move it. Completed tasks leave the list.',
        ),
        'studio docs service canvas.get-board --json',
      ],
      [
        l('Resource creation and conversion'),
        l(
          'Choose New file in Explorer, enter a name, select a template and optionally turn off Open after creation. Set separate defaults in Type mappings for creation, viewing and conversion by file or folder and extension. An inactive default falls back. Explicit inactive choices fail.',
        ),
        'explorer.list-resource-types · explorer.list-creators · explorer.list-converters',
      ],
      [
        l('Any file'),
        l(
          'New file defaults to Any file. Names without extensions, dotfiles and compound extensions are supported. File templates preserve the extension you type, including case, and add their default only when omitted. Project folders require a matching extension. Switch to Any file to create a regular file instead.',
        ),
        'LICENSE · .env · archive.tar.gz · Notes.MD',
      ],
      [
        l('New file form'),
        l(
          'Declare match and create with schema, uiSchema and template on resource.types. Use project.types for structural checks. Call explorer.preview-create before explorer.create-resource. Read nodes and revisions with files.get-mindmap and supply expectedRevision for writes.',
        ),
        '{"slot":"resource.types","id":"note","title":"Note","match":{"dir":false,"extensions":[".note"]},"create":{"schema":{"type":"object","required":["title"],"properties":{"title":{"type":"string","maxLength":100}}},"uiSchema":{"title":{"defaultFrom":"name"}},"template":{"$text":"# {title}"}}}',
      ],
      [
        l('Third-party plugins and resource forms'),
        l(
          'Parse the result of explorer.get-create-schema with JSON.parse and render SchemaForm from @studio/ui. Serialize form data into values. Read defaults with useSlotMappings. Only users can change them in Settings. Specify type or use dir and path for the default creator.',
        ),
        "const services = useExtensionServices()\nconst [value, setValue] = useState({})\nconst type = 'files:mindmap'\nconst { data } = useData(async () =>\n  JSON.parse(await services.call('explorer.get-create-schema', { type })), [])\nconst create = async () => {\n  const input = { type, path: 'Trip.mindmap', values: JSON.stringify(value) }\n  await services.call('explorer.preview-create', input)\n  await services.call('explorer.create-resource', input)\n}\nreturn data && <><SchemaForm {...data} name=\"Trip\" value={value} onChange={setValue} />\n  <Button onClick={create}>Create</Button></>",
      ],
      [
        l('Conversion permissions and topic revisions'),
        l(
          'Declare both the Explorer router and the converter service in consumes. Find service via explorer.list-converters. Set converter to choose a provider. Pass the latest revision as expectedRevision. On VERSION_CONFLICT reread and review changes. Ask before calling files.upgrade-mindmap on older maps.',
        ),
        '{\n  "permissions": [\n    "read",\n    "write"\n  ],\n  "consumes": [\n    "explorer.get-create-schema",\n    "explorer.preview-create",\n    "explorer.create-resource",\n    "explorer.list-converters",\n    "explorer.export-resource",\n    "files.export-resource",\n    "explorer.import-resource",\n    "files.import-resource",\n    "files.get-mindmap",\n    "files.create-topic"\n  ]\n}\n\nconst services = useExtensionServices()\nconst exportMap = () => services.call(\'explorer.export-resource\', {\n  path: \'Trip.mindmap\', target: \'Trip.opml\', converter: \'files:mindmap.export\'\n})\nconst importMap = () => services.call(\'explorer.import-resource\', {\n  path: \'Trip.opml\', target: \'Copy.mindmap\', converter: \'files:mindmap.import\'\n})',
      ],
      [
        l('Project detection and viewer capabilities'),
        l(
          'Empty directories remain folders. A validated manifest takes precedence. If several structures match, choose a type inside the folder and reset it in the project context menu. Choices are scoped to explorer and path. Restricted entries and unsupported manifests prevent project loading. Viewers list preview, editing, copy conversion and export capabilities.',
        ),
        'project.types → identify.allFiles → item.projectType → item.presentation (package | folder)\nresource.views → viewerCapabilities → resolveViewer',
      ],
      [
        l('Mind map'),
        l(
          'Files includes mind maps. In Explorer, choose New file and then Mind map. Double-click a topic to edit it or drag to reorder or reparent it. Changes save automatically. Preview XMind, FreeMind and OPML directly. For Markdown, choose Mind map in General → Type mappings. Convert external formats to an editable copy to keep the original unchanged.',
        ),
        'Trip.mindmap/map.json\n.xmind · .mm · .opml · .md · .markdown',
      ],
      [
        l('Mind map viewer API'),
        l(
          'Files provides three viewers. Use mindmap for project folders, mindmap.exchange for XMind, FreeMind and OPML, and optionally mindmap.markdown for Markdown. Set dir to true to query folder declarations. Check the actual project type and permissions before opening.',
        ),
        'studio docs service files.detect-format --json\nstudio docs action explorer.open-with --json\n\nconst services = useExtensionServices()\nservices.call("files.detect-format", { name: "Trip.mindmap", dir: true })\nservices.call("files.get-capabilities", { owner: "files", id: "mindmap" })\n\n{"consumes":["files.detect-format","files.get-capabilities"]}',
      ],
      [
        l('Permissions and troubleshooting'),
        l(
          'Use trusted packages. Check the source, version, enabled state, integrity and dependencies. Always use filtered file services. Unlocking grants no decryption rights to AI or third parties. Preview updates first.',
        ),
        'studio extension list --global\nstudio update --dry-run',
      ],
    ],
    [
      [
        l('Runtime and slots'),
        l(
          'The framework mounts one shell.root. Providers render Slot and contributors declare contributes.slots. Context filters run before ascending order. To replace a replaceable view, reuse its slot and contribution ID with a distinct plugin ID. Disabling restores the original. Protected files, filters and other plugins’ preferences are off limits.',
        ),
        'studio docs slots --json',
      ],
      [
        l('Exclusive slots and selection order'),
        l(
          'Declare single mode and the mapping path in exposes.slots. After access and matching checks, prefer a temporary choice, user default, primary, editor, then fallback. Use order within each tier. Filters stay independent.',
        ),
        '{"id":"resource.views","mode":"single","selectable":true,"mapping":{"keys":["item.dir","item.ext"]}}\n\nconst s = useStudio()\nconst result = s.registry.resolve("resource.views", { item }, s.config.slotAssociations)\nconst viewer = resolveViewer(s, item)',
      ],
      [
        l('Register an alternative viewer'),
        l(
          'Use a distinct contribution ID and the alternative role to join type mappings without replacing an official view. Use useSlotMappings to inspect mappings. Changing defaults requires state.write. File services and filters still protect content.',
        ),
        '{"slot":"resource.views","id":"outline.markdown","title":"Outline","role":"alternative","render":true,"match":{"dir":false,"extensions":[".md",".markdown"]}}\n\nstudio docs sdk resolveViewer --json\nstudio docs sdk useSlotMappings --json',
      ],
      [
        l('Services, commands and preferences'),
        l(
          'services requests host operations. provides publishes host handlers. Callers declare consumes. Register actions with useCommand and invoke with run. Public settings are explorer-scoped. Declare read and write separately. Read-only mode rejects writes.',
        ),
        'studio docs services\nstudio docs interfaces explorer',
      ],
      [
        l('Files, events and lifecycle'),
        l(
          'Read project-relative paths through projectFiles and save with the revision. Preserve drafts and reread after conflicts. Dispose watch and subscribe listeners on unmount and reload. Never put secrets in shared state or config.',
        ),
        "const files = projectFiles(useStudio(), item.path)\nconst source = await files.read('index.md')\nawait files.save('index.md', text, source.revision)",
      ],
      [
        l('Components and language'),
        l(
          'Use @studio/ui. Enable the component gallery under Appearance for examples. Use useLabels for translated text and ui.languages for dictionaries. The signatures below come from shipped declarations. Operations still require permission.',
        ),
        "import { Button, useLabels } from '@studio/ui'",
      ],
    ],
    [
      [
        l('Create a project plugin'),
        l(
          'Use Node.js 24+. Edit the studio field in package.json and index.tsx in a separate source folder. The template creates and opens directory projects through project.types, project.templates and resource.views. Match manifest order in definePlugin.',
        ),
        'studio extension create outline --project\ncd outline\nnpm install\nnpm run typecheck\nstudio extension build .',
      ],
      [
        l('Pages, cards and preferences'),
        l(
          'Pair layout.navigation with layout.content for pages. Use dashboard.widgets for cards. For settings.content use your own plugin ID and the settings surface. Restrict resource.views with a matcher.',
        ),
        '{"slot":"settings.content","id":"outline","surface":"settings","render":true}',
      ],
      [
        l('Offer an extension point'),
        l(
          'Describe the slot in exposes.slots and render it in a view. Pass only public context. Contributors target the same slot in contributes.slots.',
        ),
        '{"exposes":{"slots":[{"id":"outline.actions","multiple":true}]}}\n<Slot name="outline.actions" />',
      ],
      [
        l('Call services and observe settings'),
        l(
          'Declare consumes in the manifest. Get services in the component and call them from an event handler. The host execute function handles service-call. Public scalars support read and readwrite. Writes after reads check revisions.',
        ),
        '{"consumes":["explorer.validate-name"],"consumesSettings":["outline.showTitle:read"]}\nconst services = useExtensionServices()\nconst validate = () => services.call("explorer.validate-name", "Notes")\nconst prefs = usePluginSettings("outline")\nuseEffect(() => prefs.subscribe("showTitle", console.log), [prefs])',
      ],
      [
        l('Plugin authorization'),
        l('Ask for separate grants to encrypt and decrypt plugin data. Locking revokes access.'),
        '{"permissions":["privacy.authorize.run","privacy.encrypt.run"],"consumes":[{"contract":"privacy.prepare-grant","version":1},{"contract":"privacy.approve-grant","version":1},{"contract":"privacy.encrypt","version":1}]}\nconst auth = useAuthorization()\nconst encryption = useEncryption()\nconst protect = async () => {\n  if (await auth.request("encrypt")) return encryption.encrypt({ draft: true })\n}',
      ],
      [
        l('Private plugin storage'),
        l('Access private plugin settings, disposable cache or durable data without filesystem paths.'),
        '{"services":["pluginStorage"]}\nconst prefs = pluginStorage(useStudio(), "config")\nconst save = async () => {\n  const old = await prefs.read("theme")\n  await prefs.write("theme", "dark", old?.revision ?? null)\n}',
      ],
      [
        l('Preview and local deployment'),
        l(
          'Run in the target explorer. Use --global for personal deployment or --local for a project. Failed builds keep the last good version. Dirty edits defer reload. Review changed grants. Uninstall retains separate sources.',
        ),
        'cd ..\nstudio extension dev ./outline --global --dry-run\nstudio extension deploy ./outline --local --dry-run\nstudio extension rollback outline --local --dry-run',
      ],
      [
        l('Pack, publish and roll back'),
        l(
          'Check the package name, package version and files. Test the archive in isolation before publishing to a confirmed registry. Review plans before updating or removing.',
        ),
        'cd outline\nstudio extension verify .\nstudio extension pack .\nstudio extension install ./outline-1.0.0.tgz --global --dry-run\nnpm publish ./outline-1.0.0.tgz --access public --dry-run\nstudio extension update outline --global --dry-run\nstudio extension uninstall outline --global --dry-run',
      ],
    ],
    [
      [
        l('AI guide'),
        l('Enable AI discovery'),
        'studio extension list --json\nstudio extension skill studio\nstudio extension skill studio/skill.md',
      ],
    ],
  ]
}
