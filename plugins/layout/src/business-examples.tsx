import { useState } from 'react'
import {
  ProductLogo, SelectableCard,
  Disclosure,
  downloadFile,
  MermaidDiagram,
  useDiagrams,
  Field,
  Card,
  Button,
  Input,
  IconButton,
  Checkbox,
  Switch,
  Table,
  SelectField,
  Badge,
  Alert,
  Avatar,
  Menubar,
  NavigationMenu,
  useLabels,
} from '@studio/ui'
import { GlyphArrowLeft as ArrowLeft, GlyphArrowRight as ArrowRight, GlyphArrowUpDown as ArrowUpDown, GlyphChartColumn as ChartColumn, GlyphDownload as Download, GlyphLanguages as Languages, GlyphMoon as Moon, GlyphPanelLeft as PanelLeft, GlyphPlus as Plus, GlyphSun as Sun, GlyphTrash2 as Trash2 } from '@studio/ui'

export function DataDemo() {
  const t = useLabels(),
    [filter, query] = useState(''),
    [reverse, sort] = useState(false),
    [column, show] = useState(true),
    [page, go] = useState(0),
    [selection, select] = useState<string[]>([])
  const [rows, set] = useState([
    'Studio',
    'Atlas',
    'Linea',
    'Forma',
    'Journal',
    'Paper',
    'Orbit',
    'Objects',
    'Echo',
    'Figma',
  ])
  const items = rows.filter((r) => r.toLowerCase().includes(filter.toLowerCase())).sort()
  if (reverse) items.reverse()
  const last = Math.max(0, Math.ceil(items.length / 4) - 1)
  const batch = t('Delete selected')
  return (
    <div className="demo-stack">
      <div className="demo-row">
        <Input
          className="max-w-48"
          placeholder={t('Filter names')}
          aria-label={t('Filter names')}
          value={filter}
          onChange={(e) => {
            query(e.target.value)
            go(0)
          }}
        />
        <Button onClick={() => sort(!reverse)}>
          <ArrowUpDown />
          {t('Sort names')}
        </Button>
        <Checkbox
          label={t('Status column')}
          checked={column}
          onCheckedChange={(v) => show(!!v)}
        />
        <Button
          disabled={!selection.length}
          onClick={() => {
            set(rows.filter((x) => !selection.includes(x)))
            select([])
            go(0)
          }}
        >
          <Trash2 />
          {batch} ({selection.length})
        </Button>
      </div>
      <Table
        caption={t('Projects')}
        columns={[t('Name'), ...(column ? [t('Status')] : [])]}
        rows={items
          .slice(page * 4, page * 4 + 4)
          .map((r) => [
            <Checkbox
              label={r}
              checked={selection.includes(r)}
              onCheckedChange={(v) => select(v ? [...selection, r] : selection.filter((i) => i !== r))}
            />,
            ...(column
              ? [<Badge>{r.length > 5 ? t('Draft') : t('Published')}</Badge>]
              : []),
          ])}
      />
      <div className="demo-line">
        <small>
          {items.length} {t('records')}
        </small>
        <div className="demo-row">
          <IconButton label={t('Previous page')} disabled={!page} onClick={() => go(page - 1)}>
            <ArrowLeft />
          </IconButton>
          {Array.from({ length: last + 1 }, (_, i) => (
            <Button key={i} aria-pressed={page === i} onClick={() => go(i)}>
              {i + 1}
            </Button>
          ))}
          <IconButton
            label={t('Next page')}
            disabled={page >= last}
            onClick={() => go(page + 1)}
          >
            <ArrowRight />
          </IconButton>
        </div>
      </div>
    </div>
  )
}

export function Charts() {
  const diagrams = useDiagrams()
  const t = useLabels(),
    labels = [t('Trend'), t('Bars'), t('Share')],
    [type, set] = useState(0)
  const data = [25, 48, 40, 67, 56, 85, 72],
    sum = data.reduce((n, x) => n + x, 0)
  const csv = 'Day,Views\n' + data.map((n, i) => 'D' + (i + 1) + ',' + n).join('\n')
  let offset = 0
  return (
    <div className="demo-stack">
      <div className="demo-line">
        <b>
          {t('Weekly visits')} · {sum}
        </b>
        <Button onClick={() => downloadFile(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'studio-report.csv')}>
          <Download />
          CSV
        </Button>
      </div>
      <div className="demo-row">
        {labels.map((l, i) => (
          <Button key={l} aria-pressed={type === i} onClick={() => set(i)}>
            {l}
          </Button>
        ))}
      </div>
      <svg
        viewBox="0 0 300 112"
        role="img"
        aria-label={labels[type] + ' ' + data.join(', ')}
        className="w-full max-h-44"
      >
        {type === 2 ? (
          data.map((n, i) => {
            const start = offset
            offset += n
            return (
              <circle
                key={i}
                cx="150"
                cy="55"
                r="40"
                pathLength={sum}
                fill="none"
                strokeWidth={22}
                stroke={'hsl(' + (210 + i * 39) + ' 72% 53%)'}
                strokeDasharray={n + ' ' + sum}
                strokeDashoffset={-start}
              >
                <title>
                  D{i + 1} · {n}
                </title>
              </circle>
            )
          })
        ) : (
          <>
            {[20, 50, 80].map((y) => (
              <path key={y} stroke="var(--line)" d={'M 0 ' + y + 'h300'} />
            ))}
            {!type && (
              <polyline
                fill="none"
                strokeWidth={2.5}
                stroke="var(--link)"
                points={data.map((v, i) => 20 + i * 43 + ',' + (95 - v)).join(' ')}
              />
            )}
            {data.map((v, i) => (
              <g key={i} fill="var(--link)">
                {type ? (
                  <rect x={9 + i * 43} y={95 - v} width={22} height={v} rx={3} />
                ) : (
                  <circle cx={20 + i * 43} cy={95 - v} r={4} />
                )}
                <text textAnchor="middle" fontSize={11} x={20 + i * 43} y={109} fill="var(--ink)">
                  {v}
                </text>
              </g>
            ))}
          </>
        )}
      </svg>
      <MermaidDiagram diagrams={diagrams.client} text={t('flowchart LR\n A[Visit] --> B[Browse] --> C[Order]')} />
      {diagrams.viewer}
      <Disclosure title={t('Report table')}>
        <Table
          caption={t('Views')}
          columns={['Day', 'Views']}
          rows={data.map((v, i) => ['D' + (i + 1), v])}
        />
      </Disclosure>
    </div>
  )
}
export function AccessDemo() {
  const t = useLabels(),
    [signed, set] = useState(true),
    [editor, edit] = useState(false),
    [count, add] = useState(0)
  return (
    <div className="demo-stack">
      <div className="demo-line">
        {t('Signed in')}
        <Switch value={signed} onChange={set} label={t('Signed in')} />
      </div>
      {signed ? (
        <>
          <div className="demo-line">
            {t('Can edit')}
            <Switch value={editor} onChange={edit} label={t('Can edit')} />
          </div>
          <Button variant="outline" disabled={!editor} onClick={() => add(count + 1)}>
            <Plus />
            {t('Add record')} · {count}
          </Button>
        </>
      ) : (
        <Alert>{t('Guest view. Sign in to continue.')}</Alert>
      )}
    </div>
  )
}
export function ShellDemo() {
  const [dark, theme] = useState(false),
    [expanded, expand] = useState(true),
    [size, font] = useState(14),
    [en, lang] = useState(false),
    [page, go] = useState(0)
  const names = en ? ['Home', 'Library'] : ["Home", "Library"]
  return (
    <div className="demo-shell" data-theme={dark ? 'dark' : 'light'}>
      <div className="demo-line p-2 border-b border-[var(--line)] flex-wrap">
        <IconButton label={expanded ? "Collapse sidebar" : "Expand sidebar"} onClick={() => expand(!expanded)}>
          <PanelLeft />
        </IconButton>
        <b className="flex items-center gap-2">
          <ChartColumn size={16} />
          Studio
        </b>
        <IconButton label={"Language"} onClick={() => lang(!en)}>
          <Languages />
        </IconButton>
        <IconButton label={"Toggle theme"} onClick={() => theme(!dark)}>
          {dark ? <Sun /> : <Moon />}
        </IconButton>
        <IconButton label={"Font size"} onClick={() => font(size === 18 ? 14 : size + 2)}>
          Aa
        </IconButton>
      </div>
      <div className="flex min-h-32">
        {expanded && (
          <div className="p-2 border-r border-[var(--line)]">
            {names.map((n, i) => (
              <Button key={i} aria-pressed={page === i} onClick={() => go(i)}>
                {n}
              </Button>
            ))}
          </div>
        )}
        <div className="p-4" style={{ fontSize: size }}>
          <b>{names[page]}</b>
          <div className="flex items-center gap-2 mt-4">
            <Avatar name="Jo" />
            Jamie
          </div>
        </div>
      </div>
    </div>
  )
}
export function Navigation() {
  const [value, set] = useState('Studio'),
    t = useLabels()
  return (
    <div className="demo-stack">
      <Menubar.Root className="demo-row">
        {[t('Files'), t('View')].map((name) => (
          <Menubar.Menu key={name}>
            <Menubar.Trigger asChild><Button>{name}</Button></Menubar.Trigger>
            <Menubar.Portal>
              <Menubar.Content className="menu">
                {['Studio', 'Atlas'].map((v) => (
                  <Menubar.Item key={v} onSelect={() => set(v)}>
                    {v}
                  </Menubar.Item>
                ))}
              </Menubar.Content>
            </Menubar.Portal>
          </Menubar.Menu>
        ))}
      </Menubar.Root>
      <NavigationMenu.Root aria-label={t('Example navigation')}>
        <NavigationMenu.List className="demo-row">
          {['Studio', 'Atlas', 'Linea'].map((v) => (
            <NavigationMenu.Item key={v}>
              <NavigationMenu.Link active={v === value} asChild>
                <Button aria-pressed={v === value} onClick={() => set(v)}>
                  {v}
                </Button>
              </NavigationMenu.Link>
            </NavigationMenu.Item>
          ))}
        </NavigationMenu.List>
      </NavigationMenu.Root>
    </div>
  )
}
export function LoadDemo() {
  const [error, set] = useState(true),
    t = useLabels()
  return (
    <div className="demo-stack">
      {error ? (
        <Alert tone="warning">{t('Form failed to load')}</Alert>
      ) : (
        <Alert tone="success">{t('Loaded')}</Alert>
      )}
      <Button variant="outline" onClick={() => set(!error)}>
        {error ? t('Retry') : t('Simulate error')}
      </Button>
    </div>
  )
}

export function BrandCard() {
  const t = useLabels(),
    [on, set] = useState(false)
  return (
    <Card
      title={
        <>
          <ProductLogo label="Sitenera" />{' '}
          Sitenera
        </>
      }
      actions={
        <Button variant="outline" onClick={() => set(!on)}>
          {on ? t('Hide details') : t('View details')}
        </Button>
      }
    >
      <small>{t('Brand mark and card actions')}</small>
      {on && <p>{t('The mark inherits the current theme color.')}</p>}
    </Card>
  )
}

export function CursorDemo() {
  const t = useLabels()
  const [size, resize] = useState(10),
    [page, go] = useState(0)
  const total = 84
  const start = page * size
  const end = Math.min(total, start + size)
  return (
    <div className="demo-stack">
      <div className="demo-line">
        <span>
          {start + 1} – {end} / {total}
        </span>
        <div className="demo-row">
          <IconButton
            label={t('Previous batch')}
            disabled={page === 0}
            onClick={() => go(page - 1)}
          >
            <ArrowLeft />
          </IconButton>
          <Badge>{page + 1}</Badge>
          <IconButton
            label={t('Next batch')}
            disabled={end === total}
            onClick={() => go(page + 1)}
          >
            <ArrowRight />
          </IconButton>
        </div>
      </div>
      <Field label={t('Rows per page')}>
        <SelectField
          label={t('Rows per page')}
          items={['10', '20', '50', '100']}
          value={size}
          onValueChange={(v) => {
            go(0)
            resize(Number(v))
          }}
        />
      </Field>
    </div>
  )
}

export function SelectableCardDemo() {
  const [checked, setChecked] = useState(false)
  return (
    <div className="w-48">
      <SelectableCard label="Example.png" checked={checked} onCheckedChange={setChecked}
        preview={<ProductLogo />} onOpen={() => setChecked(!checked)}
        actions={[{ title: 'Select', run: () => setChecked(true) }]} />
    </div>
  )
}
