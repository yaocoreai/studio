---
name: studio-development
description: Studio-Plugins entwickeln, debuggen und paketieren, Beiträge für Slots registrieren und Berechtigungen prüfen.
---

# Plugin-Entwicklung

Nach Prüfung direkt `studio extension deploy ID --yes --json` verwenden. Nur zur Vorschau `studio extension dev ID --yes --json` verwenden. Vertrauenswürdige lokale Builds laufen automatisch. Nur bei Aufforderung bestätigen. Die Mac-App benötigt kein Terminal. Keine Passwörter anfordern. Eine Vorschau bleibt bis zum Ersatz, zur Installation derselben ID oder zum Beenden aktiv. Für den verbundenen Tab `studio open PATH --verify --json` verwenden. Die Ansicht meldet ihre Sichtbarkeit. Interaktionen separat testen.

Projektlokale Plugins sind Standard. Quellen und Abhängigkeiten vor der Freigabe prüfen.

`studio extension list --skills --json` · `studio extension list --sources --json` · `studio extension create inspector` · `studio extension dev inspector --dry-run` · `studio extension deploy inspector --dry-run` · `studio extension create vendor --standalone`

`@studio/sdk` · `@studio/sdk/server` · `parseResourceRange(uri)` · `formatResourceRange(uri, range)` · `readTextRange(text, range)` · `replaceTextRange(text, range, replacement)`

`@studio/sdk` → `resourceAddress`, `fileSelection`, `aiInstructions`. `@studio/ui` → `ResourceStatus`, `ResourceProperties`, `resourceCopyActions`, `menuGroups`. Explorer → `file.menu`, `folder.menu`, `project.menu`, `resource.menu`, `resource.properties`. Files → `file.status`.

`studio extension skill studio/skill.md`


explorer.canvas und explorer.difference zeigen jeweils eine Ansicht unter den Tabs. Dateiinhalte werden nicht übergeben. Frage Tabs und Dateien mit eigenen Berechtigungen ab.

Nutze `item.fragment` für die Überschrift und `item.navigationId` für wiederholte Sprünge. Beide Werte sind flüchtig. Interne Linkweiterleitung erfordert resource.links.

## Persönliche und projektbezogene Entwicklung

Für persönliche Plugins `--global` und `~/.studio/plugins/outline` verwenden, für Projekt-Plugins `--local` und `./.studio/plugins/outline`. Im Stammordner des Arbeitsbereichs beginnen. Bei vorhandenem Quellcode die Erstellung überspringen und den Pfad an dev und deploy übergeben. Vor `--yes` Quellcode, Abhängigkeiten, Rechte und Ziel prüfen. Die Vorschau hat echte Dateirechte. Mit fiktiven Daten testen und nur auf Wunsch bereitstellen.

Mit `studio extension store list` Speicherbedarf und Verweise prüfen. Vor der manuellen Bereinigung mit `studio extension store prune` die Vorschau `studio extension store prune --dry-run` verwenden.

```sh
studio extension create outline --local
npm --prefix ./.studio/plugins/outline install
studio extension dev outline --local --dry-run
studio extension dev outline --local --yes
# Ctrl+C
npm --prefix ./.studio/plugins/outline run typecheck
studio extension deploy outline --local --dry-run
studio extension deploy outline --local --yes
studio extension info outline --local
```

Die Wiederherstellung nach Buildfehlern und ungespeicherte Änderungen testen. Bei geänderten Rechten erneut prüfen und die Vorschau neu starten. Für Updates erneut deploy verwenden. Lokale Plugins müssen nicht veröffentlicht werden.

## Umsetzung und Verteilung

1. Anbieter des Slots, Beitrags-ID, Eingaben, Berechtigungsprüfungen und Verhalten bei fehlenden Abhängigkeiten klären. Dazu `docs/runtime.ax/index.mdx`, das öffentliche SDK und das Manifest des Anbieters prüfen. Eine eigene ID wählen und die offiziellen Voreinstellungen beibehalten.
2. Den Ordner der [Befehlsvorlage](templates/command-de/plugin.json) kopieren. Paketnamen, ID, Titel und Befehl ändern. In `package.json` den Wert von `studio.manifest` auf `plugin.json` setzen. Beide Versionen müssen übereinstimmen. Nur benötigte Berechtigungen und Dienste deklarieren.
3. Ansichten unter `contributes.slots` registrieren. Für Karten `dashboard.widgets`, für Einstellungen `settings.content` verwenden. Zum Ersetzen einer öffentlichen Ansicht denselben Slot und dieselbe Beitrags-ID verwenden, `render` auf true setzen und eigene Rechte anfordern. React-Ansichten verwenden `@studio/ui` und `@studio/sdk`. Die Felder `entry` und `viewBundle` deklarieren, die Reihenfolge des Manifests beachten und nach Installation der Entwicklungsabhängigkeiten `studio extension build <dir>` ausführen. Projekt-Plugins mit `studio extension create <id>` anlegen.
4. Dateidienst und Filter des Hosts verwenden. Bei fehlgeschlagenen Prüfungen Zugriff verweigern. Keine direkten Zugriffe auf fremde DOMs, interne Module oder den Datenträger. Beim Deaktivieren Abonnements, Ansichten, Timer und Aufgaben freigeben.
5. Paket mit `npm pack --dry-run` prüfen und mit `npm pack` erstellen. In einem temporären HOME und Testarbeitsbereich `studio extension install ./package.tgz --local` und `studio doctor` ausführen. Vor und nach der Freigabe, ohne optionale Abhängigkeiten, nach erneuter Aktivierung und Deinstallation sowie auf schmalen Bildschirmen testen. Nur auf ausdrücklichen Wunsch veröffentlichen.

## Exklusive Slots und Ansichten

`project.types` verwendet standardmäßig `presentation: "package"`. Mit `folder` erscheinen Untereinträge im Baum und in der Suche. Bei der automatischen Auswahl haben passende Dateiendungen Vorrang vor allgemeinen Ansichten mit nur `item.dir`.

Die Verträge unten prüfen. Anbieter deklarieren in `exposes.slots` die Felder `mode: "single"`, `selectable: true` und `mapping.keys` (für Ressourcen `["item.dir", "item.ext"]`). Mit `Slot` anzeigen, mit `registry.get` auflisten und mit `registry.resolve` auswählen. Werkzeuge können nebeneinander bestehen. Dateifilter laufen weiterhin nacheinander.

Den folgenden Eintrag in `contributes.slots` aufnehmen und die Ansicht in derselben Reihenfolge bereitstellen. Eine eigene ID verhindert das Ersetzen einer offiziellen Ansicht. Nach Rechte- und Kontextprüfung gelten nacheinander temporäre Wahl, Benutzervorgabe, offizielles primary, primary einer Erweiterung, editor und fallback. Innerhalb einer Stufe gilt order. alternative erfordert eine ausdrückliche Wahl oder Benutzervorgabe. openWith begrenzt die Menüauswahl.

Dateien mit `ResourceView` anzeigen, Optionen mit `resolveViewer` prüfen und optional `ViewerSwitcher` in eigenen Ansichten verwenden. `requestViewer(owner, id)` nur bei Benutzeraktionen aufrufen. Drittanbieter dürfen mit `useSlotMappings` Zuordnungen lesen, aber keine Vorgaben ändern. Auf Einstellungen → Allgemein → Typzuordnungen verweisen. Mit fiktiven Dateien ungespeicherte Änderungen, geschützte Inhalte, Deaktivierung, erneute Aktivierung und Zurücksetzen prüfen.

Dateibaum und Werkzeugleisten der offiziellen Plugins enthalten keine Ansichtsauswahl. Nur Vorschau oder Bearbeiten anzeigen. In der Vorschau Änderungen und Schreibvorgänge verhindern. Der Modus ändert keine Zuordnungen. Ohne explizite Auswahl folgen geöffnete Dateien nach dem Speichern der neuen Zuordnung. Mit Testdateien Wechsel nach dem Speichern, Neuladen und Zurücksetzen prüfen.

Dateien und Ordner gleicher Endung haben eigene Vorgaben. Art und Status lassen sich kombinieren. Über „Als Ordner öffnen“ können Sie Projektdateien durchsuchen. Unter „Neue Datei“ einen Projekttyp wählen, um eine Vorlage zu verwenden.

`resourceKind(useStudio(), item)` · `match.dir = false` (Datei) · `match.dir = true` + `project.types` (Projektordner)

```json
{
  "slot": "resource.views",
  "id": "outline.markdown",
  "title": "Outline",
  "role": "alternative",
  "render": true,
  "match": {
    "dir": false,
    "extensions": [
      ".md",
      ".markdown"
    ]
  }
}
```

```sh
studio docs slots explorer --json
studio docs interfaces files --json
studio docs sdk resolveViewer --json
studio docs sdk useSlotMappings --json
studio docs ui ViewerSwitcher --json
```

Nutze `pluginStorage(useStudio(), area)` für Einstellungen, Cache und Daten des Plug-ins. Der Host bestimmt Pfad und Identität. Keine Zugangsdaten speichern.

`config | cache | data` · `services: ["pluginStorage"]` · `permissions: ["plugin.storage.read", "plugin.storage.write"]` · `studio docs sdk pluginStorage --json`

## Projekterkennung und Anzeigefunktionen

In `project.types` Verzeichnisendung und `identify` angeben. `allFiles`, `anyFiles` und `allDirectories` prüfen alle Dateien, mindestens eine Datei bzw. alle Verzeichnisse direkt im Ordner. `item.projectState` und `item.projectType` aus `list` verwenden. Für `resource.views` die Felder `projectType` und `viewerCapabilities` setzen. `resolveViewer` liefert `reason` und `diagnostics`. Für `ViewerSwitcher` den Eintrag `layout.open-settings` in `consumes` ergänzen. Angaben zu Funktionen erteilen keine Rechte.

```json
[
  {"slot":"project.types","id":"book","match":{"dir":true,"extensions":[".book"]},"identify":{"allFiles":["index.json"]}},
  {"slot":"resource.views","id":"book","match":{"dir":true,"extensions":[".book"]},"projectType":"demo:book","viewerCapabilities":{"preview":true,"edit":false,"convert":true,"export":true},"render":true}
]
```

### .ax-Projekt- und Aufgabenstatus

Den Projektstatus nur als `project.status` in `index.json` speichern. Erstellung, Einstellungen und Karten verwenden diesen Wert. Jede Aufgabe hat eine eigene `column` in den drei festen Spalten. Das Verschieben einer Aufgabe ändert den Projektstatus nicht.

`todo` · `in-progress` · `done`

Die feste Spalten-ID hat Vorrang vor Name und Abschlusskennzeichen. Bei unbekanntem Projektstatus verwenden Karten und SDK den Standardwert, ohne die Datei zu ändern. Vor dem Speichern der Projekteinstellungen einen gültigen Status auswählen.

`document.get-board` benötigt `project.tasks.read` und `project.info.read`. status ist der Projektstatus, revision gilt nur für das Board. Für Statusänderungen die Revision von get-project-status verwenden.

Für `list-tasks` und `get-board-summary` genügt `project.tasks.read`. Änderungen erfordern zusätzlich `project.tasks.write`. Statusänderungen benötigen `project.info.read` und `project.info.write`. Anfangswerte lesen, Projekt und Board getrennt abonnieren und bei Änderungen erneut lesen. Löschungen im offenen Board bestätigen lassen. true bedeutet nur Annahme der Anfrage. Abbrechen erhält die Aufgabe. Mit `get-task` prüfen.

```tsx
useExtensionEvent('document.status-changed', refreshStatus, onError, { project })
useExtensionEvent('document.board-changed', refreshTasks, onError, { project })
const actions = useExtensionActions()
const requestDelete = () => actions.run('document.delete-task', {
  path: project, id, expectedRevision: board.revision,
})
```

## Funktionen gezielt nachschlagen

Mit studio docs service document.list-tasks --json den Vertrag prüfen. Vollständige IDs in consumes und nur nötige permissions angeben. Nach useExtensionEvent Daten neu laden und beim Schreiben expectedRevision senden. Typen und Zugriffsverweigerung in einem separaten Projekt testen.

## API für Mindmaps

Dateien bietet mindmap für Projektordner, mindmap.exchange für XMind, FreeMind und OPML sowie optional mindmap.markdown für Markdown. Für Ordner dir auf true setzen. Vor dem Öffnen Projekttyp und Berechtigungen prüfen.

Nur benötigte Aufrufe in `consumes` deklarieren. `files.list-formats`, `files.list-viewers`, `files.detect-format` und das Ereignis `files.viewers-changed` beziehen sich standardmäßig auf Dateien. Für Ordner `{ "dir": true }` übergeben. Endungen liefern nur Kandidaten. Mit `explorer.projects.read` über `explorer.list-projects` den `projectType` `files:mindmap` prüfen. Die Einstiegsdatei ist `map.json`. Leere Ordner und gleichnamige Dateien gelten nicht als Projekte. `files.get-capabilities` erteilt keine Rechte. `explorer.open-with` nur auf Benutzeraktion mit `explorer.tabs.run` und `read` aufrufen. Externe Formate vor dem Bearbeiten in eine Kopie umwandeln. `mindmap` nicht als Plugin-ID verwenden und Zuordnungen nie direkt ändern.

```json
{
  "consumes": ["files.detect-format", "files.get-capabilities", "explorer.open-with"],
  "permissions": ["explorer.tabs.run", "read"]
}
```

```tsx
const services = useExtensionServices()
const actions = useExtensionActions()
const inspectFolder = () => services.call('files.detect-format', { name: 'Trip.mindmap', dir: true })
const inspectViewer = () => services.call('files.get-capabilities', { owner: 'files', id: 'mindmap' })
const openOutline = () => actions.run('explorer.open-with', {
  path: 'Trip.md', owner: 'files', id: 'mindmap.markdown'
})
```

## Globale Dialoge aus verschachtelten iframes

Ergänze `plugin.json` um diese Felder. Öffne `GlobalPrompt` aus `@studio/ui` nach einer Benutzeraktion und entferne die Komponente in `onConfirm`, `onCancel` und `onError`.

```json
{
  "consumes": ["layout.show-prompt"],
  "permissions": ["layout.prompts.run"]
}
```

Rufe `layout.show-prompt` mit `useExtensionActions()` aus `@studio/sdk` auf. Das Ergebnis enthält `confirmed`, `value` und `choice`. Unterscheide Abbruch und fehlende Berechtigung. Pro Plugin darf nur eine Anfrage offen sein. Übermittle keine Passwörter, Tokens oder geschützten Originaltexte.

## Ressourcen erstellen und konvertieren

In resource.types match und create mit schema, uiSchema und template deklarieren. Dienste unter consumes angeben und read und write anfordern. values ist eine JSON-Zeichenfolge. Beide Konvertierungsdienste deklarieren. files.upgrade-mindmap nur nach Bestätigung aufrufen. Bei Konflikten neu laden.

`extensions` in `explorer.list-resource-types` enthält auch Anzeigeformate. Zum Erstellen `createExtensions` prüfen. Files zeigt `.mdx` an, erstellt für Markdown aber nur `.md`. Bestehende Pfade mit `explorer.resolve-resource` ermitteln. Zeilen in `useSlotMappings` über `slot`, `ctx.item.dir` und `type` unterscheiden. `exampleConsumes` nennt zusätzliche Dienste für das Beispiel und gewährt keine Rechte.

`explorer.create-file`, `explorer.create-project` und `explorer.request-create` öffnen „Neue Datei“. Der Host zeigt Formulare aus `resource.types` mit `DialogForm` und `SchemaForm` aus `@studio/ui` an. Nur Dateivorlagen erlauben eigene Endungen. Für Vorschau und Erstellung übergeben Sie `type`, `dir: false`, `useFileName: true` (`explorer.preview-create`, `explorer.create-resource`).

- `explorer.list-resource-types`, `explorer.get-resource-type`, `explorer.resolve-resource`, `explorer.list-creators`, `explorer.get-create-schema`, `explorer.request-create`
- `resource.converters` → `explorer.list-converters`, `explorer.import-resource`, `explorer.export-resource`, `explorer.convert-resource`
- `files.validate-mindmap`, `files.list-topics`, `files.get-topic`, `files.get-topic-path`, `files.search-topics`
- `files.create-topic`, `files.update-topic`, `files.move-topic`, `files.duplicate-topic`, `files.reorder-topics`, `files.delete-topic`, `files.batch-topics`
- `files.active-mindmap`, `files.selected-topic`, `files.mindmap-changed`, `files.topic-selection-changed`, `files.mindmap-view-changed`


```json
{"slot":"resource.types","id":"note","title":"Note","match":{"dir":false,"extensions":[".note"]},"create":{"schema":{"type":"object","required":["title"],"properties":{"title":{"type":"string","maxLength":100}}},"uiSchema":{"title":{"defaultFrom":"name"}},"template":{"$text":"# {title}"}}}
```

Bei Text, Markdown und interaktiven Dokumenten entfällt values. Mindmaps starten mit einem Thema. Prüfe vor dem Hinzufügen weiterer Knoten die Version.

```ts
const services = useExtensionServices()
async function create() {
  const input = { type: 'files:mindmap', path: 'Trip.mindmap', values: JSON.stringify({ title: 'Trip' }) }
  const plan = await services.call('explorer.preview-create', input)
  return services.call('explorer.create-resource', input)
}
async function add(project: string) {
  const map = await services.call('files.get-mindmap', { project })
  if (!map.stable) return
  return services.call('files.create-topic', {
    project, expectedRevision: map.revision, parentId: map.topics[0].id, title: 'Plan'
  })
}
```

```sh
studio docs service explorer.get-create-schema --json
studio docs service files.batch-topics --json
studio docs action explorer.request-create --json
studio docs ui SchemaForm --json
```

### Drittanbieter und Ressourcenformulare

Das Ergebnis von explorer.get-create-schema mit JSON.parse lesen und mit SchemaForm aus @studio/ui anzeigen. Eingaben als JSON-Text in values senden. useSlotMappings liest die Vorgaben. Nur Benutzer ändern sie in den Einstellungen. type oder dir und path angeben.

```json
{
  "permissions": [
    "read",
    "write"
  ],
  "consumes": [
    "explorer.get-create-schema",
    "explorer.preview-create",
    "explorer.create-resource",
    "explorer.list-converters",
    "explorer.export-resource",
    "files.export-resource",
    "explorer.import-resource",
    "files.import-resource",
    "files.get-mindmap",
    "files.create-topic"
  ]
}
```


```tsx
import { useState } from 'react'
import { useExtensionServices, useData } from '@studio/sdk'
import { Button, SchemaForm } from '@studio/ui'

function CreateMap() {
  const services = useExtensionServices()
  const [value, setValue] = useState({})
  const type = 'files:mindmap'
  const { data } = useData(async () =>
    JSON.parse(await services.call('explorer.get-create-schema', { type })), [])
  const create = async () => {
    const input = { type, path: 'Trip.mindmap', values: JSON.stringify(value) }
    await services.call('explorer.preview-create', input)
    await services.call('explorer.create-resource', input)
  }
  return data && <><SchemaForm {...data} name="Trip" value={value} onChange={setValue} />
    <Button onClick={create}>Create</Button></>
}
```

### Konvertierungsrechte und Themenversionen

Explorer-Router und Konvertierungsdienst in consumes angeben. Mit explorer.list-converters den service ermitteln und über converter auswählen. Die neueste revision als expectedRevision übergeben. Bei VERSION_CONFLICT erneut lesen und Änderungen prüfen. Vor files.upgrade-mindmap die Zustimmung einholen.

```ts
const services = useExtensionServices()
const exportMap = () => services.call('explorer.export-resource', {
  path: 'Trip.mindmap', target: 'Trip.opml', converter: 'files:mindmap.export'
})
const importMap = () => services.call('explorer.import-resource', {
  path: 'Trip.opml', target: 'Copy.mindmap', converter: 'files:mindmap.import'
})
```

- `files.list-converters`, `files.convert-resource`, `files.import-resource`, `files.export-resource`
- `files.focus-topic`, `files.edit-topic`, `files.expand-topic`, `files.collapse-topic`
- `files.set-mindmap-layout`, `files.set-mindmap-connection`, `files.fit-mindmap`, `files.center-mindmap`, `files.undo-mindmap`, `files.redo-mindmap`


## Eigene Formulare in verschachtelten Ansichten

Deklariere `layout.overlay` mit `surface: "overlay"` und `render: true`. Setze in `provides` die Felder `kind: "action"`, `runtime: "view"` und `visibility: "private"`. Verwende identische Werte für `id` und `command` sowie Objektschemas für Ein- und Ausgabe.

Verwende `useOverlayLauncher` in der aufrufenden Ansicht und `useOverlayForm` mit `Modal` aus `@studio/ui` im Overlay. Rufe nach der Prüfung `request.submit(result)` auf. `request.cancel()` liefert null zurück. Verwende `request.signal` für asynchrone Aufgaben.

Für öffentliche Einstellungen die revision aus usePluginSettings(owner).snapshot(key) an das Overlay übergeben und set(key, JSON.stringify(value), revision) verwenden. Keine Geheimnisse speichern. Dateien über fileSystem(useStudio()).write(path, text, revision) aktualisieren und erneut lesen. Bei Konflikten den Entwurf behalten und request.submit(result) erst nach erfolgreichem Speichern aufrufen.

Prüfe Schreibrechte und Version vor dem Speichern. Übertrage keine vertraulichen Daten.

## Mehrsprachige Dokumente

Die englische Standarddatei ist index.mdx. Ergänzen Sie index-zh.mdx oder index-zh-CN.mdx. In den Plugin-Einstellungen ist „Oberflächensprache übernehmen“ standardmäßig aktiv. Die Reihenfolge ist Sprachvariante, Sprache, Basisdatei. Deaktiviert gilt die Basisdatei. Ein gültiger Plugin-Pfad hat Vorrang vor entry in index.json. Zu docs/home.mdx passt docs/home-de.mdx. Nur MDX wird berücksichtigt. Übersetzungen selbst bereitstellen. Die angezeigte Datei bearbeiten, explizite Pfade und Manifest beibehalten. Alle Varianten teilen Canvas, Board und Medien und werden zusammen exportiert.

`followDocumentLanguage` = `true` · `documentEntry` · `portable.entryExtensions` = `[".mdx"]`

```json
{
  "permissions": ["read", "project.info.read"],
  "consumes": ["document.list-document-languages", "document.resolve-document-entry"]
}
```

```ts
const api = useExtensionServices()
const project = 'Demo.ax'
const variants = await api.call('document.list-document-languages', { project })
const { base, entry, language, matchedLanguage, following } =
  await api.call('document.resolve-document-entry', { project })
```

Ohne Sprachabgleich wird die Basisdatei verwendet. Der Wechsel wartet auf ausstehende Speichervorgänge. Manuell geöffnete Dateien behalten ihren Pfad. Für die automatische Auswahl einen Program-Knoten ohne src verwenden. Die Basisdatei behalten. Mehrdeutige Varianten wie index-zh-CN.mdx und index-zh_CN.mdx werden übersprungen.

list-document-languages liefert auch bei deaktivierter Sprachwahl projektbezogene Pfade. Bei resolve-document-entry steht ein leeres matchedLanguage für die Basisdatei. Beide Dienste liefern nur Metadaten. Zum Speichern Pfad und Revision vom Bearbeitungsbeginn verwenden.

## Tastenkürzel

In contributes.keybindings ID mit Plugin-Präfix, title, keys und scope angeben. Mit useKeybinding globale Befehle in layout.overlay und lokale Befehle in der Ansicht registrieren.

`studio docs keybindings --json`

Verwende `primary` oder `keys` und optional `secondary` (etwa `Leader J`). Registriere nur einen Handler und prüfe beide Projektbelegungen und die aktuelle Präfixtaste.

Plugin authorization · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

Unter macOS nur auf Wunsch `studio app install` ausführen. Beim ersten Start oder fehlendem Standardordner einen Ordner wählen. `studio` fügt einen Arbeitsbereich hinzu. Manuell in der Seitenleiste wechseln. Für Tests `--no-open` verwenden.

`studio app start --window -w .` öffnet WebKit, `--browser` den Browser. Die Adresse von `studio app status` öffnet eine unabhängige Seite.

Mit `studio status --all --json` die Instanzen anzeigen und bei Bedarf mit `-p PORT` auswählen. Nach `studio open "docs/report.md" --no-open --json` die URL aus `resources[0].url` im integrierten Codex-Browser öffnen und die Darstellung prüfen. Bestehende Tabs bleiben unverändert. Nach einem Neustart einen neuen Link anfordern.

Mit `useViewLifecycle()` die Sichtbarkeit prüfen und mit `useQuery` unkritische Abfragen in derselben Ansicht wiederverwenden. Der Anbieter meldet deklarierte Änderungen über `useExtensionEvents().emit`. Abonnenten deklarieren die ID in `consumes` und verwenden `invalidateOn`.
