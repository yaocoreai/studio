---
name: studio-development
description: Studio-Plugins entwickeln, debuggen und paketieren, Beiträge für Slots registrieren und Berechtigungen prüfen.
---

# Plugin-Entwicklung

Für eigene Datei- und Ordnerformate liefert `studio extension skill studio/custom-formats.md` vollständige Beispiele auf Englisch für Parser, Bearbeitung, Speichern und Versionskonflikte.

## Architekturentscheidungen

Dateien und Verzeichnisse sind Ressourcen. Plugins geben ihnen eine fachliche Bedeutung. Bevorzugen Sie Markdown, HTML und JSON. Fehlt ein optionaler Viewer, bleibt der normale Zugriff im Rahmen der Berechtigungen und Filter erhalten.

1. Nutzen Sie zuerst Betriebssystem, Browser, npm und Projektabhängigkeiten. Eigenständige Anwendungen lassen sich über Komponenten, Dienste oder einen Proxy einbinden.
2. Erweitern Sie das Plugin, das Daten und Schreibregeln verwaltet. Dashboard ordnet Widgets an. CX liefert die Aufgaben und verschiebt Karten.
3. Erstellen Sie ein Plugin, wenn sich die Funktion unabhängig deaktivieren lassen soll.
4. Nutzen Sie öffentliche Verträge. Neue Verträge brauchen konkrete Anbieter und Verbraucher sowie Regeln für Berechtigungen, Fehler und fehlende Anbieter.
5. Ändern Sie den Kern nur für fehlende allgemeine Mechanismen. Begründen Sie die Lücke und lassen Sie Geschäftsregeln und Plugin-IDs im Plugin.

Deaktivieren Sie den Standardanbieter. Prüfen Sie mit einem unabhängigen Plugin und gleichen Rechten den öffentlichen SDK-Zugriff, abgelehnte Zugriffe und die Bereinigung beim Entladen. Untersuchen Sie Lücken in der Architektur.

## Start und Geltungsbereich

Mit `stu .` das aktuelle Verzeichnis öffnen. `stu client list` zeigt die Clients. Mit `stu client use ID` auswählen und mit `stu client start` starten. `stu launcher list` zeigt gespeicherte Ordner, `stu status --all --json` laufende Sitzungen. `stu run NAME` führt ein Projektskript aus. Zuerst `stu .` starten, dann `stu proxy list` im selben Ordner. Dienste mit `npm run dev` starten. Die Vorschau installiert keine Projektpakete.

Projektpakete in studio.plugins der package.json eintragen und mit `stu list --json` prüfen. Bei `stu extension create ID --local --json` den zurückgegebenen Quellpfad verwenden. Die CLI speichert den Bereitstellungsstatus im Benutzerverzeichnis. Native Clients nur für den Benutzer registrieren und den Code prüfen. `stu client revoke ID` widerruft die Clientfreigabe, `stu trust revoke .` das Ordnervertrauen.

Clientansichten mit clientView registrieren, Sitzungen mit clientSessions suchen und mit navigateTo wechseln. Bei signierten Produkten kann createClient(product, sdk) die Methode openSession(session) für das native Fenster zurückgeben. Tickets von launchUrl geheim halten. Den unabhängigen Client im Studio-Repository mit `npm run test:mac:orbit` testen.

Öffne einen Ordner mit `studio .`. Die Konfiguration ist optional. Definiere plugins und config im Feld studio von package.json. Verwende `studio run dev` für ein vorhandenes Skript und `studio link ./tools/outline` für lokale Quellen. Vertrauenswürdiger Code läuft mit Benutzerrechten. Reine Vertragspakete können contractNamespace deklarieren. !/ markiert einen Wechsel des Dateisystems.

Reine Vertrags-Plugins (`contracts`) stehen unter Plugin-Verträge. Pakete mit nur einem Slot (`ui.languages`, `ui.themes`, `ui.icons`, `ui.fonts`) erscheinen unter Erscheinungsbild. Mehrere Einträge im selben Slot zählen als ein Paket. Gemischte Plugins und Plugins mit Einstellungen oder Code bleiben in der Seitenleiste. Suche und `layout.open-settings` mit `pluginId` öffnen auch deaktivierte Pakete.

Jedes Plugin der Standardauswahl muss `studio.description` in `package.json` angeben. Für Drittanbieter ist das Feld optional. Beschreibe den Nutzen in einem kurzen englischen Satz. Verwende ihn in allen Sprachpaketen einschließlich Englisch als Schlüssel für Tooltips, Suche und Plugin-Details. Pflege Anleitungen und Skill-Zusammenfassungen getrennt.

Mit `skill` in package.json lässt sich der Leitfaden bei Bedarf abrufen. Mit `"proactiveSkill": true` erscheint unter KI-Fähigkeiten ein Schalter. Nutzer entscheiden, ob die Zusammenfassung in die Projektanweisungen aufgenommen wird.

Nach Prüfung direkt `studio extension deploy ID --yes --json` verwenden. Nur zur Vorschau `studio extension dev ID --yes --json` verwenden. Vertrauenswürdige lokale Builds laufen automatisch. Nur bei Aufforderung bestätigen. Die Mac-App benötigt kein Terminal. Keine Passwörter anfordern. Eine Vorschau bleibt bis zum Ersatz, zur Installation derselben ID oder zum Beenden aktiv. Für den verbundenen Tab `studio open PATH --verify --json` verwenden. Die Ansicht meldet ihre Sichtbarkeit. Interaktionen separat testen.

Projektlokale Plugins sind Standard. Quellen und Abhängigkeiten vor der Freigabe prüfen.

`studio extension list --skills --json` · `studio extension list --sources --json` · `studio extension create inspector` · `studio extension dev inspector --dry-run` · `studio extension deploy inspector --dry-run` · `studio extension create vendor --standalone`

`@studio/sdk` · `@studio/sdk/server` · `parseResourceRange(uri)` · `formatResourceRange(uri, range)` · `readTextRange(text, range)` · `replaceTextRange(text, range, replacement)`

`@studio/sdk` → `resourceAddress`, `fileSelection`, `aiInstructions`. `@studio/ui` → `ResourceStatus`, `ResourceProperties`, `resourceCopyActions`, `menuGroups`. Explorer → `file.menu`, `folder.menu`, `project.menu`, `resource.menu`, `resource.properties`. Files → `file.status`.

`studio extension skill studio/skill.md`


explorer.canvas und explorer.difference zeigen jeweils eine Ansicht unter den Tabs. Dateiinhalte werden nicht übergeben. Frage Tabs und Dateien mit eigenen Berechtigungen ab.

Nutze `item.fragment` für die Überschrift und `item.navigationId` für wiederholte Sprünge. Beide Werte sind flüchtig.

Mit `linkFiles: true` in `project.types` öffnet das Projekt verlinkte Dateien. `item.linkedFile` und `item.navigationId` dienen nur der Navigation und werden nicht gespeichert.

## Entwurfsmuster für die Oberfläche

Verwende `@studio/ui` und die Designvariablen des Themas. Aktiviere die Komponenten unter Darstellung und öffne „Entwurfsmuster“. Prüfe die Eigenschaften mit `studio docs ui PreferenceRow --json`.

- `SettingsExample`. In `settings.content` gruppiert `PreferenceGroup` zusammengehörige Optionen. `description` erklärt den Geltungsbereich, `footer` enthält Fußnoten. Nutze `PreferenceSwitch` für Schalter und `PreferenceRow` für Beschriftung und Beschreibung links sowie das Steuerelement rechts. Für dichte Listen eignet sich `compact`.
- `ResultsExample`. Zeige zuerst `LoadingState`, bei Fehlern `ErrorState` mit Abhilfe und nur nach erfolgreicher leerer Antwort `EmptyState`. In `Disclosure` passt `compact`. Nutze `ViewState` für Bereiche und `InlineMessage` für Felder. Beende offene Vorgänge beim Entfernen der Ansicht.
- Mit `TagInput` bearbeiten Sie eine kommagetrennte Zeichenfolge über `value` und `onChange`. Eingabetaste, Komma und mehrzeiliges Einfügen erzeugen Tags. Prüfen Sie vor dem Speichern auch die laufende Eingabe.
- `ActionsExample`. Bei `Button` steht `primary` für die Hauptaktion, `outline` für einzelne Aktionen und `ghost` für die Werkzeugleiste. Beschrifte `IconButton` und bestätige Löschvorgänge mit `ConfirmDialog`. Verwende `<Button variant="outline" wrap>` für lange übersetzte Beschriftungen einzelner Schaltflächen in schmalen Zeilen.

Übersetze Texte. Prüfe Tastatur, Fokus, schmale Ansichten, helle und dunkle Themen, Schreibschutz und fehlende Anbieter. Verlasse dich nie allein auf Farbe oder Hover.

## Umsetzung und Verteilung

1. Anbieter des Slots, Beitrags-ID, Eingaben, Berechtigungsprüfungen und Verhalten bei fehlenden Abhängigkeiten klären. Dazu `docs/runtime.mx/en.mdx`, das öffentliche SDK und das Manifest des Anbieters prüfen. Eine eigene ID wählen und die offiziellen Voreinstellungen beibehalten.
2. Den Ordner der [Befehlsvorlage](templates/command-de/package.json) kopieren. Paketnamen, ID, Titel und Befehl ändern. In `package.json` stehen name und version auf oberster Ebene und die Plugin-Felder unter studio. Nur benötigte Berechtigungen und Dienste deklarieren.
3. Ansichten unter `contributes.slots` registrieren. Für Karten `dashboard.widgets`, für Einstellungen `settings.content` verwenden. Zum Ersetzen einer öffentlichen Ansicht denselben Slot und dieselbe Beitrags-ID verwenden, `render` auf true setzen und eigene Rechte anfordern. React-Ansichten verwenden `@studio/ui` und `@studio/sdk/react`. Die Felder `entry` und `viewBundle` deklarieren, die Reihenfolge des Manifests beachten und nach Installation der Entwicklungsabhängigkeiten `studio extension build <dir>` ausführen. Projekt-Plugins mit `studio extension create <id>` anlegen.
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

`config | cache | data` · `services: ["pluginStorage"]` · `studio docs sdk pluginStorage --json`

## Projekterkennung und Anzeigefunktionen

In `project.types` Verzeichnisendung und `identify` angeben. `allFiles`, `anyFiles` und `allDirectories` prüfen alle Dateien, mindestens eine Datei bzw. alle Verzeichnisse direkt im Ordner. `item.projectState` und `item.projectType` aus `list` verwenden. Für `resource.views` die Felder `projectType` und `viewerCapabilities` setzen. `resolveViewer` liefert `reason` und `diagnostics`. Für `ViewerSwitcher` den Eintrag `layout.open-settings` in `consumes` ergänzen. Angaben zu Funktionen erteilen keine Rechte.

```json
[
  {"slot":"project.types","id":"book","match":{"dir":true,"extensions":[".book"]},"identify":{"allFiles":["index.json"]}},
  {"slot":"resource.views","id":"book","match":{"dir":true,"extensions":[".book"]},"projectType":"demo:book","viewerCapabilities":{"preview":true,"edit":false,"convert":true,"export":true},"render":true}
]
```

### CX · Aufgaben im Board

CX zeigt offene Aufgaben im Dashboard. Der Name öffnet die Arbeitsfläche, der Titel die Karte. Der Status verschiebt die Karte. Erledigte Aufgaben verschwinden aus der Liste.

Der Status steht nur in `column`. `canvas.get-board` benötigt `project.tasks.read`. Änderungen erfordern `project.tasks.write` und die aktuelle Revision von index.json. Bei Änderungen neu laden und Löschungen mit `get-task` prüfen.

`todo` · `in-progress` · `done`

```tsx
useExtensionEvent('canvas.board-changed', refreshTasks, onError, { project })
const actions = useExtensionActions()
const requestDelete = () => actions.run('canvas.delete-task', {
  path: project, id, expectedRevision: board.revision,
})
```

## Funktionen gezielt nachschlagen

Mit studio docs service canvas.list-tasks --json den Vertrag prüfen. Vollständige IDs in consumes und nur nötige permissions angeben. Nach useExtensionEvent Daten neu laden und beim Schreiben expectedRevision senden. Typen und Zugriffsverweigerung in einem separaten Projekt testen.

## API für Mindmaps

Dateien bietet mindmap für Projektordner, mindmap.exchange für XMind, FreeMind und OPML sowie optional mindmap.markdown für Markdown. Für Ordner dir auf true setzen. Vor dem Öffnen Projekttyp und Berechtigungen prüfen.

Nur benötigte Aufrufe in `consumes` deklarieren. `files.list-formats`, `files.list-viewers`, `files.detect-format` und das Ereignis `files.viewers-changed` beziehen sich standardmäßig auf Dateien. Für Ordner `{ "dir": true }` übergeben. Endungen liefern nur Kandidaten. Mit `explorer.projects.read` über `explorer.list-projects` den `projectType` `files:mindmap` prüfen. Die Einstiegsdatei ist `map.json`. Leere Ordner und gleichnamige Dateien gelten nicht als Projekte. `files.get-capabilities` erteilt keine Rechte. `explorer.open-with` nur auf Benutzeraktion mit `read` aufrufen. Externe Formate vor dem Bearbeiten in eine Kopie umwandeln. `mindmap` nicht als Plugin-ID verwenden und Zuordnungen nie direkt ändern.

```json
{
  "consumes": ["files.detect-format", "files.get-capabilities", "explorer.open-with"],
  "permissions": ["read"]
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

Ergänze `package.json` um diese Felder. Öffne `GlobalPrompt` aus `@studio/ui` nach einer Benutzeraktion und entferne die Komponente in `onConfirm`, `onCancel` und `onError`.

```json
{
  "studio": { "consumes": ["layout.show-prompt"] }
}
```

Das Beispiel nutzt das Standardlayout. Für andere Anbieter die Aktions-ID oder den versionierten Vertrag in `studio.consumes` deklarieren und an `GlobalPrompt.action` oder `ViewerSwitcher.settingsAction` übergeben.

Rufe `layout.show-prompt` mit `useExtensionActions()` aus `@studio/sdk/react` auf. Das Ergebnis enthält `confirmed`, `value` und `choice`. Unterscheide Abbruch und fehlende Berechtigung. Pro Plugin darf nur eine Anfrage offen sein. Übermittle keine Passwörter, Tokens oder geschützten Originaltexte.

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
import { useExtensionServices, useData } from '@studio/sdk/react'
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

CX öffnet die unendliche Arbeitsfläche mit Aufgabenboard. Beim ersten Öffnen sind alle Elemente sichtbar, danach werden Position und Zoom wiederhergestellt. CX darf auch in Unterordnern kein weiteres CX enthalten. Ein File-Knoten mit `props.src` auf `./Manual.mx` zeigt MX an.

In `Manual.mx/` liegen Dateien wie `de.md` und `en.mdx` zur direkten Bearbeitung ohne Manifest oder vorgeschriebenen Ressourcenordner. Vorrang haben die lokale Auswahl, die Oberflächensprache, dieselbe Sprache und Schrift, dann die erste lesbare Sprachdatei in Namensreihenfolge. CX und MX gelten nur für Verzeichnisse.

## Tastenkürzel

In contributes.keybindings ID mit Plugin-Präfix, title, keys und scope angeben. Mit useKeybinding globale Befehle in layout.overlay und lokale Befehle in der Ansicht registrieren.

`studio docs keybindings --json`

Verwende `primary` oder `keys` und optional `secondary` (etwa `Leader J`). Registriere nur einen Handler und prüfe beide Projektbelegungen und die aktuelle Präfixtaste.

Plugin authorization · `studio docs sdk useAuthorization --json` · `useEncryption()` · `useSecrets()` · `usePrivacy()` · `privacy.authorize.run` · `privacy.prepare-grant` + `privacy.approve-grant`

Nur auf Wunsch `studio launcher install` ausführen. `stu` zeigt Hilfe, `stu .` öffnet den Browser. Ordner im Launcher wählen.

`studio launcher start --window -w .` öffnet WebKit, `--browser` den Browser. Die Adresse von `studio launcher status` öffnet eine unabhängige Seite.

Mit `studio status --all --json` die Instanzen anzeigen und bei Bedarf mit `-p PORT` auswählen. Nach `studio open "docs/report.md" --no-open --json` die URL aus `resources[0].url` im integrierten Codex-Browser öffnen und die Darstellung prüfen. Bestehende Tabs bleiben unverändert. Nach einem Neustart einen neuen Link anfordern.

Mit `useViewLifecycle()` die Sichtbarkeit prüfen und mit `useQuery` unkritische Abfragen in derselben Ansicht wiederverwenden. Der Anbieter meldet deklarierte Änderungen über `useExtensionEvents().emit`. Abonnenten deklarieren die ID in `consumes` und verwenden `invalidateOn`.

## Datenschutz für Projekte

Das optionale Feld `resourceCapabilities["privacy.resource"]` in project.types bestimmt die Aktionen pro Datei. children delegiert eine Ebene an die Regeln des jeweiligen Projekts. Ohne Deklaration entfällt das Projektmenü für Datenschutz. Einzeldateien behalten ihre eigenen Befehle.

```json
{
  "slot": "project.types",
  "id": "book",
  "match": {
    "dir": true,
    "extensions": [
      ".book"
    ]
  },
  "resourceCapabilities": {
    "privacy.resource": {
      "version": 1,
      "options": {
        "rules": [
          {
            "names": [
              "index.mdx"
            ],
            "operations": [
              "redact"
            ]
          },
          {
            "extensions": [
              ".md",
              ".mdx"
            ],
            "exclude": [
              "index.mdx"
            ],
            "operations": [
              "redact",
              "encrypt",
              "decrypt"
            ]
          }
        ],
        "children": [
          "multilingual:mx"
        ]
      }
    }
  }
}
```

Verträge werden unter contracts definiert. Implementierungen verwenden provides mit implements. Verbraucher geben ID und Version unter consumes an. Die Auswahl erfolgt in den Einstellungen.

`studio docs contracts --json`

ctx.provide(name, binding, version) folgt der Anbieterauswahl. JS, MJS, TS und web.transform können mount(root) für stu preview open exportieren.

DOM-Ansichten nutzen @studio/sdk und @studio/sdk/dom, React-Hooks @studio/sdk/react. npm-Pakete mit runtime server und system.native.run benötigen eine eigene Freigabe in stu . und laufen mit Benutzerrechten. Mit stu trust revoke . widerrufen und neu starten.

Mit `stu extension create sample --dom` ein DOM-Plugin ohne React erstellen.

Mit stu host use PAKET global geprüfte npm-Hostmodule auswählen. Aktuelle Prüfung vor dem Wechsel erforderlich. Vollzugriff in allen Projekten. Danach neu starten.

`stu host list` · `stu host remove ID`

Standardmäßig wird das Betriebssystem verwendet. In Einstellungen → Arbeitsbereich → Autorisierung lässt sich ein eigenes Passwort festlegen. Der Tresor bleibt unabhängig. Anbieter exportieren capabilities und verify.

## Übersetzungen prüfen

Mit `useTranslation()` aus `@studio/sdk/react` feste englische Schlüssel für Titel, Beschreibungen, Beiträge, barrierefreie Beschriftungen und ganze Meldungen verwenden. Platzhalter wie `{count}` erst nach der Übersetzung ersetzen. IDs und Benutzerdaten unverändert lassen. Für vorinstallierte Plugins `languages/<locale>/package.json` für en, zh-CN, de, ja und ko aktualisieren. Drittanbieter können über `ui.languages` einzelne Einträge ersetzen.

`node --test tests/integration/language.test.mjs tests/integration/translation-coverage.test.mjs`

## ResourceView · CX / MX

CX benötigt nur index.json. Inhalte sind optionale File-Knoten. MX bietet die Sprachwahl in der Dateileiste an. Automatische Auswahl löscht die lokale Präferenz. Links und Änderungen beziehen sich auf die echte Datei. Beide Plugins funktionieren unabhängig. Eigene Ansichten nutzen viewerCapabilities.embed und ResourceView mit container, item, presentation.selector und onSelectOption. Bei inlineToolbar zuerst ungesicherte Änderungen klären und dann returnViewResult aufrufen. Beispiel unter tests/fixtures/variant-view.
