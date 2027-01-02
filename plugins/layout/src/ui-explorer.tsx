function QuickSample() {
  const [open, show] = useState(false),
    [q, set] = useState('')
  const t = useLabels()
  const title = t('Command palette')
  return (
    <>
      <Button onClick={() => show(true)}>
        {title}
        <ShortcutBadge keys="Mod+Shift+P" />
      </Button>
      {open && (
        <QuickList
          title={title}
          query={q}
          onQuery={set}
          placeholder={title}
          items={[{ id: 'demo', label: title }]}
          onSelect={() => show(false)}
          onClose={() => show(false)}
        />
      )}
    </>
  )
}
function DialogSample() {
  const [open, set] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => set(true)}>
        New file
      </Button>
      {open && (
        <DialogForm
          title={"New file"}
          confirm={"Create"}
          onCancel={() => set(false)}
          onSubmit={() => set(false)}
        >
          <Field label={"Name"}>
            <Input placeholder={"Enter name"} />
          </Field>
        </DialogForm>
      )}
    </>
  )
}
function SchemaSample() {
  const [value, set] = useState({})
  return (
    <SchemaForm
      schema={{
        type: 'object',
        properties: {
          title: { type: 'string', title: "Title" },
          enabled: { type: 'boolean', title: "Enable" },
        },
      }}
      value={value}
      onChange={set}
    />
  )
}
import { lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useStudio } from '@studio/sdk/react'
import {
  ActionTooltip,
  Button,
  QuickList,
  ShortcutBadge,
  PreferenceGroup,
  PreferenceRow,
  PreferenceSwitch,
  SchemaForm,
  DialogForm,
  Field,
  IconButton,
  CanvasWindowHeader,
  useCanvasElements,
  type CanvasLine,
  Input,
  Badge,
  Shadcn as UI,
  EmptyState,
  ViewState,
  Toolbar,
  useLabels,
  Spinner,
  Separator,
  LoadingState,
  ErrorState,
} from '@studio/ui'
import { GlyphCheckSquare as CheckSquare, GlyphClock3 as Clock3, GlyphCode2 as Code2, GlyphColumns2 as Columns2, GlyphComponent as Component, GlyphDatabase as Database, GlyphFolderTree as FolderTree, GlyphGlobe as Globe, GlyphGrid2X2 as Grid2X2, GlyphLayers as Layers, GlyphListFilter as ListFilter, GlyphMaximize2 as Maximize2, GlyphMonitor as Monitor, GlyphMoon as Moon, GlyphPanelTop as PanelTop, GlyphRotateCcw as RotateCcw, GlyphSearch as Search, GlyphSmartphone as Smartphone, GlyphSun as Sun, GlyphTextCursorInput as TextCursorInput } from '@studio/ui'
import * as F from './form-examples'
import * as V from './visual-examples'
import * as B from './business-examples'
import {
  Menus,
  Layers as Overlays,
  Dialogs,
  Disclosure,
  Tasks,
  PathDemo,
  Workbench,
  Transfer,
} from './examples'
import { styles } from './gallery-style'

const Detail = lazy(() => import('./components/detail'))
const SettingsExample = lazy(() => import('./components/settings-example'))
const ResultsExample = lazy(() => import('./components/results-example'))
const ActionsExample = lazy(() => import('./components/actions-example'))
const TableExample = lazy(() => import('./components/table-example'))
const FormExample = lazy(() => import('./components/form-example'))
const DataExample = lazy(() => import('./components/data-example'))
const CodeDemo = lazy(() => import('./editor-examples').then((m) => ({ default: m.CodeDemo })))
const RichDemo = lazy(() => import('./editor-examples').then((m) => ({ default: m.RichDemo })))
const MarkdownDemo = lazy(() =>
  import('./editor-examples').then((m) => ({ default: m.MarkdownDemo })),
)

function LineExample() {
  const [lines, setLines] = useState<CanvasLine[]>([])
  const [note, show] = useState(false)
  const windows = new Map<string, { x: number; y: number; width: number; height: number }>()
  if (note) windows.set('note', { x: 16, y: 16, width: 160, height: 96 })
  const elements = useCanvasElements({
    windows,
    view: { x: 0, y: 0, z: 1 },
    lines,
    onChange: setLines,
    onNote: () => show(true),
  })
  return (
    <div className="w-full">
      <div>{elements.menu}</div>
      <div className="board-world h-48">
        {note && <UI.Textarea className="absolute left-4 top-4 w-40 h-24 resize-none" />}
        {elements.layer}
      </div>
    </div>
  )
}

function WindowExample() {
  const [large, maximize] = useState(false)
  const [open, show] = useState(true)
  const t = useLabels()
  return open ? (
    <div className="sticky-note" style={{ position: 'relative', width: large ? '100%' : 225 }}>
      <CanvasWindowHeader
        title={t('Note')}
        maximized={large}
        onToggle={() => maximize(!large)}
        closeLabel="Close"
        onClose={() => show(false)}
      />
    </div>
  ) : <Button variant="outline" onClick={() => show(true)}>{t('Reset')}</Button>
}

function Colors() {
  const s = useStudio()
  return (
    <div className="gallery-palette">
      {['--paper', '--surface', '--ink', '--link', '--hover', '--canvas', '--muted', '--line'].map(
        (token) => (
          <Button
            variant="unstyled"
            key={token}
            tooltip={token}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText('var(' + token + ')')
                s.notice(token)
              } catch {
                s.notice('var(' + token + ')')
              }
            }}
          >
            <span style={{ background: 'var(' + token + ')' }} />
            <code>{token}</code>
          </Button>
        ),
      )}
    </div>
  )
}
function Specimen({
  onDetails,
  title,
  api,
  refs,
  children,
  wide,
}: {
  title: string
  api: string
  refs: string
  children: ReactNode
  onDetails?: () => void
  wide?: boolean
}) {
  const [revision, reset] = useState(0),
    [full, expand] = useState(false),
    t = useLabels()
  return (
    <UI.Card className="gallery-card" data-wide={wide || full} data-demo={refs}>
      <UI.CardHeader className="gallery-label">
        <h3>{onDetails ? <Button variant="unstyled" className="gallery-link" aria-label={t('Details')+' · '+api} onClick={onDetails}>{title} <span aria-hidden>→</span></Button> : title}</h3>
        <code>{api}</code>
        <div className="grow" />
        <IconButton label={t('Reset') + ' · ' + title} onClick={() => reset(revision + 1)}>
          <RotateCcw />
        </IconButton>
        <IconButton
          label={t('Expand example') + ' · ' + title}
          aria-pressed={full}
          onClick={() => expand(!full)}
        >
          <Maximize2 />
        </IconButton>
      </UI.CardHeader>
      <UI.CardContent className="gallery-stage" key={revision}>
        <Suspense fallback={<Spinner label={t('Loading')} />}>{children}</Suspense>
      </UI.CardContent>
      {full && (
        <div className="gallery-source">
          {refs.split(' ').map((r) => (
            <code key={r}>{r}</code>
          ))}
        </div>
      )}
    </UI.Card>
  )
}

export default function Preview() {
  const [wrap, setWrap] = useState(true)
  const s = useStudio(),
    t = useLabels()
  const [mobile, fit] = useState(false),
    [category, select] = useState('all'),
    [filter, query] = useState('')
  const content = useRef<HTMLDivElement>(null)
  const [detail, setDetail] = useState('')
  const saved = useRef<{offset:number;id:string}|null>(null)
  useLayoutEffect(()=>{
    const el=content.current
    if (!el) return
    if(detail){
      el.scrollTop=0
      el.querySelector<HTMLElement>('.gallery-back')?.focus({preventScroll:true})
    } else if(saved.current) {
      const {offset,id}=saved.current
      el.scrollTop=offset
      el.querySelector<HTMLElement>('[data-demo="'+CSS.escape(id)+'"] .gallery-link')?.focus({preventScroll:true})
      saved.current=null
    }
  },[detail])
  const en = s.config.language !== 'zh-CN',
    dark = s.config.theme === 'dark'
  const demo = (title: string, api: string, refs: string, body: ReactNode, wide = false) => ({
    title,
    api,
    refs,
    body,
    wide,
  })
  const groups = [
    {
      id: 'basic',
      name: t('Basic fields'),
      Icon: TextCursorInput,
      items: [
        demo(
          t('Text input'),
          'Input',
          'form/input ui/input ui/input-group',
          <F.Inputs />,
        ),
        demo(
          t('Password'),
          'PasswordInput',
          'form/password ui/password-input',
          <F.Password />,
        ),
        demo(t('Tag input'), 'TagInput', 'form/tags', <F.Tags />),
        demo(t('Number'), 'NumberInput', 'form/number', <F.Numeral />),
        demo(
          t('Number range'),
          'NumberRange',
          'form/number-range',
          <F.Dates type="number" label={t('Number')} range />,
        ),
        demo(t('Multiline text'), 'Textarea', 'form/textarea ui/textarea', <F.Note />),
        demo(t('One-time code'), 'InputOTP', 'ui/input-otp', <F.Otp />),
        demo(
          t('Form validation'),
          'Form',
          'ui/form ui/field ui/label form/form-actions form/form-field-renderer FormActions FormFieldRenderer',
          <F.Validated />,
        ),
        demo(
          t('File upload'),
          'Upload',
          'FilePicker pickFiles downloadFile form/upload form/upload/file-visual form/upload/file-preview-lightbox FilePreviewLightbox FileVisual FolderVisual form/storage-file-select StorageFileSelectBinding',
          <F.LocalUpload />,
        ),
      ],
    },
    {
      id: 'choice',
      name: t('Selections'),
      Icon: CheckSquare,
      items: [
        demo(t('Checkboxes'), 'Checkbox', 'form/checkbox ui/checkbox', <F.Checks />),
        demo(t('Radio group'), 'RadioGroup', 'form/radio ui/radio-group', <F.Radios />),
        demo('DialogForm', 'DialogForm', 'DialogActions Form', <DialogSample />),
        demo('SchemaForm', 'SchemaForm', 'JSON Schema', <SchemaSample />),
        demo(t('Switches'), 'Switch', 'form/switch ui/switch', <F.Switches />),
        demo(t('Segments'), 'ToggleGroup', 'ui/toggle-group', <F.Segments />),
        demo(
          t('Autocomplete'),
          'Combobox',
          'form/autocomplete ui/combobox',
          <F.Pickers kind="autocomplete" />,
        ),
        demo(
          t('Single select'),
          'SelectField',
          'ui/select form/select',
          <F.Pickers kind="select" />,
        ),
        demo(
          t('Multi-select'),
          'MultiSelect',
          'form/select multiple ui/popover',
          <F.MultiPicker />,
        ),
        demo(
          t('Cascading select'),
          'Cascader',
          'form/cascader',
          <F.Pickers kind="cascader" />,
        ),
        demo(
          t('Tree select'),
          'TreeSelect',
          'form/tree-select',
          <F.Pickers kind="tree-select" />,
        ),
        demo(
          t('Slider'),
          'Slider',
          'form/slider ui/slider form/slider-value SliderValueUnit',
          <F.Range />,
        ),
        demo(t('Range slider'), 'SliderRange', 'form/slider-range', <F.Range dual />),
        demo(
          t('Slider challenge'),
          'SliderChallenge',
          'ui/slider-challenge',
          <V.Challenge />,
        ),
      ],
    },
    {
      id: 'dates',
      name: t('Date & color'),
      Icon: Clock3,
      items: [
        ...(['date', 'time', 'datetime-local'] as const).flatMap((type, i) => {
          const label = [t('Date'), t('Time'), t('Date & time')][i]
          const prefix = ['Date', 'Time', 'DateTime'][i],
            name = type.split('-')[0]
          return [
            demo(
              label,
              prefix + 'Picker',
              'form/' + name + '-picker' + (i === 1 ? ' ui/time-picker' : ''),
              <F.Dates type={type} label={label} />,
            ),
            demo(
              label + t(' range'),
              prefix + 'RangePicker',
              'form/' + name + '-range-picker',
              <F.Dates type={type} label={label} range />,
            ),
          ]
        }),
        demo(t('Calendar'), 'Calendar', 'ui/calendar', <F.Calendar />),
        demo(
          t('Solid color'),
          'ColorPicker',
          'ui/color-picker ui/solid-color-picker form/color-picker',
          <F.Colors />,
        ),
        demo(
          t('Gradient'),
          'GradientColorPicker',
          'ui/gradient-color-picker',
          <F.Colors gradient />,
        ),
      ],
    },
    {
      id: 'groups',
      name: t('Composite fields'),
      Icon: FolderTree,
      items: [
        demo(
          t('Tab group'),
          'TabGroup',
          'form/tab-group ui/tabs',
          <F.Groups kind="tab" />,
        ),
        demo(t('Tag group'), 'TagGroup', 'form/tag-group', <F.Groups kind="tag" />),
        demo(t('Steps'), 'StepGroup', 'form/step-group', <F.Groups kind="step" />),
        demo(
          t('Object editor'),
          'Object',
          'form/object form/object/object-summary-media ObjectSummaryMedia SummaryLine form/composite-form-sheet CompositeFormSheet ObjectFieldsEditor',
          <F.ObjectForm />,
        ),
        demo(
          t('Sortable list'),
          'Array',
          'form/array ui/sortable-list form/summary-list-item-actions SummaryListItemActions',
          <F.ListForm />,
        ),
        demo(t('Tree data'), 'Tree', 'form/tree', <F.ListForm tree />),
        demo(
          t('Read-only fields'),
          'Display',
          'form/heading form/divider form/display ui/separator',
          <div className="demo-stack">
            <b>{t('Project details')}</b>
            <Separator.Root className="h-px bg-[var(--line)]" />
            <div className="demo-line">
              Studio UI<Badge>v1.0</Badge>
            </div>
          </div>,
        ),
        demo(t('Hidden field'), 'Hidden', 'form/hidden', <F.HiddenField />),
        demo(
          t('Load error'),
          'AppFormLoadError',
          'form/app-form-load-error',
          <B.LoadDemo />,
        ),
      ],
    },
    {
      id: 'actions',
      name: t('Actions & navigation'),
      shortName: t('Buttons & nav'),
      Icon: PanelTop,
      items: [
        demo(t('Add element'), 'useCanvasElements', 'useCanvasElements CanvasLine', <LineExample />),
        demo(t('Canvas'), 'CanvasWindowHeader', 'CanvasWindowHeader useCanvasZoom', <WindowExample />),
        demo(t('Buttons'), 'Button', 'ui/button', <V.Buttons />),
        demo(
          t('Toolbar'),
          'ButtonGroup',
          'ui/button-group ui/toggle Toolbar IconButton',
          <V.Tools />,
        ),
        demo(
          t('Menus & select'),
          'Select',
          'ui/dropdown-menu ui/context-menu ContextMenu DropdownMenu MoreMenu ViewerSwitcher',
          <Menus />,
        ),
        demo(
          t('Breadcrumbs'),
          'Breadcrumb',
          'ui/breadcrumb navigation/Link',
          <PathDemo />,
        ),
        demo(
          t('Navigation'),
          'NavigationMenu',
          'ui/menubar ui/navigation-menu',
          <B.Navigation />,
        ),
        demo(
          t('Collapse & direction'),
          'Collapsible',
          'ui/collapsible ui/direction ui/kbd',
          <V.Collapsing />,
        ),
      ],
    },
    {
      id: 'feedback',
      name: t('Overlays & feedback'),
      shortName: t('Overlays & alerts'),
      Icon: Layers,
      items: [
        demo(
          t('Dialogs & commands'),
          'Dialog',
          'ui/dialog ui/command ui/modal-content shell/page-dialog CommandPalette Modal PageDialog',
          <Dialogs />,
        ),
        demo(
          t('Hints & popovers'),
          'Tooltip',
          'PopoverPanel WorkbenchPopover useWorkbenchPopover StudioEmbed OverlayHost StatusOverlay ActionTooltip IconButton ui/tooltip ui/popover form/label-icon-tooltip LabelIconTooltip',
          <Overlays />,
        ),
        demo(
          t('Confirmation'),
          'ConfirmDialog · DialogActions',
          'ui/alert-dialog ui/confirm-provider',
          <V.ConfirmDemo />,
        ),
        demo(
          t('Messages'),
          'Alert · NoticeHost',
          'InlineMessage form/alert ui/alert ui/sonner Toast',
          <V.Notifications />,
        ),
        demo(t('Drawer'), 'Drawer', 'ui/drawer', <V.SheetDemo bottom />),
        demo(
          t('Side sheet'),
          'Sheet',
          'ui/sheet ui/sheet-view shell/page-sheet PageSheet',
          <V.SheetDemo />,
        ),
        demo(
          t('Preference group'),
          'PreferenceGroup',
          'PreferenceRow PreferenceSwitch',
          <PreferenceGroup title={"Editor"}>
            <PreferenceRow label="Program version"><Badge>1.0</Badge></PreferenceRow>
            <PreferenceSwitch label={"Wrap lines"} value={wrap} onChange={setWrap} />
          </PreferenceGroup>,
        ),
        demo(t('Command palette'), 'QuickList', 'ShortcutBadge', <QuickSample />),
        demo(t('Accordion'), 'Accordion', 'ui/accordion', <Disclosure />),
        demo(
          t('Status'),
          'ViewState',
          'ui/view-state',
          <div className="grid min-w-0 gap-3">
            <ViewState kind="info" title={t('Read only')} description={t('Read-only environment')} />
            <ViewState kind="empty" size="compact" description={t('None declared')} />
            <ViewState kind="success" size="inline" description={t('Saved')} />
            <ViewState kind="warning" size="inline" description={t('Service unavailable')} />
          </div>,
        ),
        demo(
          t('Empty state'),
          'EmptyState',
          'ui/empty',
          <EmptyState title={t('No data')}>
            {t('Open a file or project to see it here.')}
          </EmptyState>,
        ),
        demo(
          t('Error state'),
          'ErrorState',
          'ui/error-state',
          <ErrorState title={t('Plugin view failed to load')}>
            {t('Reopen this view.')}
          </ErrorState>,
        ),
        demo(
          t('Loading state'),
          'LoadingState',
          'ui/loading-state',
          <LoadingState>{t('Reading…')}</LoadingState>,
        ),
        demo(t('Loading'), 'Skeleton', 'ui/skeleton ui/spinner', <V.Loading />),
      ],
    },
    {
      id: 'patterns',
      name: t('Design patterns'),
      Icon: Layers,
      items: [
        demo(t('Settings layout'), 'SettingsExample', 'PreferenceGroup PreferenceRow PreferenceSwitch Disclosure', <SettingsExample />, true),
        demo(t('Search and feedback'), 'ResultsExample', 'Input EmptyState ErrorState LoadingState', <ResultsExample />, true),
        demo(t('Button hierarchy'), 'ActionsExample', 'Button notice ConfirmDialog', <ActionsExample />, true),
      ],
    },
    {
      id: 'advanced',
      name: t('Advanced components'),
      Icon: Component,
      items: [
        demo(t('Advanced table'), 'AppTable', 'DataTable table/table tree sorting selection reorder', <TableExample/>, true),
        demo(t('Dynamic form'), 'AppForm', 'form/form FormControlLayer validation array groups', <FormExample/>, true),
        demo(
          t('Filter, sort & batch'),
          'AppDataView',
          'data/data-view data/data-batch-menu data/data-filter-form data/data-toolbar data/data-pagination data/data-view-options ui/pagination TypedColumnCell AppDataViewOptions AppDataFilterForm AppDataBatchMenu AppDataToolbar AppTableColumnHeader',
          <DataExample />,
          true,
        ),
      ]
    },
    {
      id: 'data',
      name: t('Data & reports'),
      Icon: Database,
      items: [
        demo(
          t('Reports'),
          'AppReport',
          'ui/chart MermaidDiagram report/app-report report/views report/workbook-download MetricGrid TrendChart BarChart ShareChart ReportTable WorkbookDownload ReportWorkbookDownload',
          <B.Charts />,
        ),
        demo(t('Table & progress'), 'Table', 'ui/table ui/progress', <Tasks />),
        demo(
          t('Cursor pagination'),
          'CursorPagination',
          'data/data-cursor-pagination AppDataCursorPagination',
          <B.CursorDemo />,
        ),
        demo('SelectableCard', 'SelectableCard', 'ui/selectable-card', <B.SelectableCardDemo />),
        demo(
          t('Brand card'),
          'Card',
          'ui/card ui/product-logo ProductLogo',
          <B.BrandCard />,
        ),
        demo(
          t('Avatar & badge'),
          'Avatar',
          'ui/avatar ui/badge ui/hover-card ui/item ui/nested-icon-action',
          <V.Identity />,
        ),
        demo(
          t('Scroll area'),
          'ScrollArea',
          'ui/scroll-area ui/cut-item-veil',
          <V.ScrollDemo />,
        ),
        demo(
          t('Carousel'),
          'Carousel',
          'ui/carousel ui/aspect-ratio',
          <V.Carousel />,
        ),
      ],
    },
    {
      id: 'editor',
      name: t('Editors'),
      Icon: Code2,
      items: [
        demo(
          t('Code editor'),
          'Monaco Editor',
          'form/code editor/monaco CodeEditor',
          <CodeDemo />,
        ),
        demo(
          t('Rich text'),
          'RichTextEditor',
          'form/richtext editor/rich-text',
          <RichDemo />,
        ),
        demo(
          t('Live preview'),
          'Markdown',
          'form/markdown editor/markdown MarkdownContent MarkdownEditor MarkdownSyntaxButton EditorTextCount',
          <MarkdownDemo />,
          true,
        ),
        demo(
          t('Document editor'),
          'Tiptap',
          'form/tiptap editor/tiptap editor/link-dialog editor/link-relations-select form/editor-expand-sheet form/editor-source-sheet EditorToolbar EditorLinkDialog LinkRelationsSelect EditorExpandButton EditorSourceButton TiptapEditor',
          <RichDemo full />,
          true,
        ),
      ],
    },
    {
      id: 'layout',
      name: t('Workbench and layout'),
      Icon: Columns2,
      items: [
        demo(t('Resizable panels'), 'Resizable', 'SidebarBackdrop ui/resizable', <V.SplitExample />),
        demo(
          t('Tree & splitter'),
          'SplitPane',
          'ui/sidebar FileTree WindowedItems FileIcon Splitter Sidebar',
          <Workbench />,
          true,
        ),
        demo(
          t('Admin layout'),
          'AdminShell',
          'shell/admin-header shell/admin-sidebar shell/admin-shell shell/admin-font-size shell/admin-locale shell/admin-theme-toggle shell/page-header shell/shell-visual ThemeProvider AdminHeader AdminSidebar AdminFontSize AdminThemeToggle ShellIdentityVisual ShellVisual PageHeader Locale',
          <B.ShellDemo />,
        ),
        demo(
          t('Access states'),
          'AccessGuard',
          'access/index auth/auth-boundary AccessPageGuard AccessActionGuard AuthBoundary GuestOnlyBoundary AuthRequiredBoundary',
          <B.AccessDemo />,
        ),
        ...(s.debug && !s.readonly
          ? [
              demo(
                t('Import & verify'),
                'StatusBar',
                'stream StatusBar',
                <Transfer />,
              ),
            ]
          : []),
        demo(t('Design tokens'), 'Tokens', 'colors CSS variables', <Colors />, true),
      ],
    },
  ]
  const all = groups.flatMap((g) => g.items)
  const selected = all.find(item=>item.refs===detail)
  const needle = filter.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const filtered = groups
    .map((g) => ({
      ...g,
      items: g.items.filter((d) =>
        needle
          ? [d.api, d.title, d.refs, g.name]
              .join(' ')
              .toLowerCase()
              .replace(/[^\p{L}\p{N}]+/gu, '')
              .includes(needle)
          : category === 'all' || g.id === category,
      ),
    }))
    .filter((g) => g.items.length)
  function browse(id: string, q = '') {
    saved.current=null
    setDetail('')
    select(id)
    query(q)
    content.current?.scrollTo(0, 0)
  }
  const count = filtered.reduce((n, g) => n + g.items.length, 0)
  return (
    <div className="gallery">
      <style>{styles}</style>
      <aside className="gallery-sidebar" aria-label={t('Component categories')}>
        <div className="gallery-search">
          <Search size={16} />
          <Input
            type="search"
            aria-label={t('Find components')}
            value={filter}
            placeholder={t('Find components…')}
            onChange={(e) => browse('all', e.target.value)}
          />
        </div>
        <nav aria-label={t('Categories')}>
          {[
            { id: 'all', name: t('All components'), Icon: Grid2X2, items: all },
            ...groups,
          ].map((group) => {
            const { id, name, items, Icon } = group
            return (
              <Button key={id} aria-pressed={id === category} onClick={() => browse(id)}>
                <Icon />
                <ActionTooltip label={name}>
                  <span>{'shortName' in group ? group.shortName : name}</span>
                </ActionTooltip>
                <small aria-hidden>{items.length}</small>
              </Button>
            )
          })}
        </nav>
        <div className="gallery-brand">
          <Component size={18} /> @studio/ui
        </div>
      </aside>
      <div className="gallery-body">
        <div className="gallery-top">
          <h1>
            {t('Components')}
            <small>{count}</small>
          </h1>
          <Toolbar aria-label={t('Preview settings')}>
            <IconButton
              label={t('Toggle theme')}
              onClick={() => s.configure('theme', dark ? 'light' : 'dark')}
            >
              {dark ? <Sun /> : <Moon />}
            </IconButton>
            <IconButton
              label={t('Density')}
              aria-pressed={s.config.compact === true}
              onClick={() => s.configure('compact', s.config.compact !== true)}
            >
              <ListFilter />
            </IconButton>
            <IconButton
              label={mobile ? t('Restore width') : t('Narrow viewport')}
              aria-pressed={mobile}
              onClick={() => fit(!mobile)}
            >
              {mobile ? <Monitor /> : <Smartphone />}
            </IconButton>
            <Button onClick={() => s.configure('language', en ? 'zh-CN' : 'en')}>
              <Globe />
              {en ? "Chinese example" : 'English'}
            </Button>
          </Toolbar>
        </div>
        <div className="gallery-scroll scroll" ref={content}>
          <div className="gallery-page" data-mobile={mobile}>
            {selected ? <>
              <Button variant="ghost" className="gallery-back" onClick={()=>setDetail('')}><span aria-hidden>←</span>{t('Back to components')}</Button>
              <h1>{selected.title}</h1>
              <Suspense fallback={<Spinner label={t('Loading')}/>}>
                <Detail api={selected.api}><Specimen {...selected} wide>{selected.body}</Specimen></Detail>
              </Suspense>
            </> : filtered.map(({ id, name, items, Icon }) => (
              <section key={id}>
                <h2>
                  <Icon size={18} />
                  {name}
                  <small aria-hidden>{items.length}</small>
                </h2>
                <div className="gallery-grid">
                  {items.map((item) => (
                    <Specimen key={item.refs} {...item} onDetails={()=>{
                      saved.current={offset:content.current?.scrollTop??0,id:item.refs}
                      setDetail(item.refs)
                    }}>
                      {item.body}
                    </Specimen>
                  ))}
                </div>
              </section>
            ))}
            {!count && (
              <EmptyState
                icon={<Search />}
                action={
                  <Button variant="outline" onClick={() => browse('all')}>{t('Clear search')}</Button>
                }
              >
                {t('No matching components')}
              </EmptyState>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
