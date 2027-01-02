import { useTranslation } from '@studio/sdk/react'
import { useState } from 'react'
import {
  EmptyState,
  Button,
  DialogActions,
  Checkbox,
  Input,
  IconButton,
  Modal,
  SelectField,
  DateField,
  Shadcn as UI,
  NumberInput,
  FilePicker,
  Slider,
  SegmentedControl,
  ColorPicker,
  Textarea,
  RadioGroup,
  Switch,
  Field,
  useLabels,
  InputOTP,
  Badge,
  Alert,
  Tabs,
  Autocomplete,
  PasswordInput, TagInput,
  DateTimeRange,
} from '@studio/ui'
import { GlyphArrowDown as ArrowDown, GlyphArrowUp as ArrowUp, GlyphCheck as Check, GlyphChevronDown as ChevronDown, GlyphChevronRight as ChevronRight, GlyphFile as File, GlyphFolder as Folder, GlyphLayoutGrid as LayoutGrid, GlyphList as List, GlyphPlus as Plus, GlyphSearch as Search, GlyphTrash2 as Trash2, GlyphX as X } from '@studio/ui'

export function Inputs() {
  const t = useLabels()
  return (
    <div className="demo-stack">
      <UI.InputGroup>
        <UI.InputGroupInput
          aria-label={t('Find files')}
          placeholder={t('Find files')}
        />
        <UI.InputGroupAddon>
          <Search />
        </UI.InputGroupAddon>
        <UI.InputGroupAddon align="inline-end">
          <UI.Kbd>⌘ K</UI.Kbd>
        </UI.InputGroupAddon>
      </UI.InputGroup>
      <Input aria-label={t('Read only')} readOnly value="studio.design" />
    </div>
  )
}
export function Tags() {
  const [value, set] = useState('design, studio')
  const t = useTranslation()
  return <TagInput label={t('Tag input')} value={value} onChange={set} />
}
export function Password() {
  const t = useLabels()
  return (
    <div className="demo-stack">
      <PasswordInput
        autoComplete="new-password"
        aria-label={t('Sample password')}
        defaultValue="studio-demo"
      />
      <small>{t('Use the eye to reveal or hide the value')}</small>
    </div>
  )
}
export function Note() {
  const t = useLabels(),
    [note, set] = useState(t('Capture an idea…'))
  return (
    <div className="demo-stack">
      <Textarea
        rows={2}
        aria-label={t('Note')}
        maxLength={120}
        value={note}
        onChange={(e) => set(e.target.value)}
      />
      <small className="text-right">{note.length} / 120</small>
    </div>
  )
}
export function Numeral() {
  const t = useLabels(),
    [n, set] = useState(8)
  return <NumberInput value={n} label={t('Spacing')} onChange={set} unit="px" max={64} />
}
export function Otp() {
  const [otp, set] = useState('248'),
    t = useLabels()
  return <InputOTP label={t('One time code')} value={otp} onChange={set} />
}
export function Checks() {
  const t = useLabels(),
    [on, toggle] = useState([true, false])
  return (
    <div className="demo-row">
      <Checkbox
        label={t('All')}
        checked={on.every(Boolean) || (on.some(Boolean) ? 'indeterminate' : false)}
        onCheckedChange={(v) => toggle([!!v, !!v])}
      />
      {[t('Design'), t('Develop')].map((label, i) => (
        <Checkbox
          key={i}
          label={label}
          checked={on[i]}
          onCheckedChange={(v) => toggle(on.map((x, j) => (i === j ? !!v : x)))}
        />
      ))}
    </div>
  )
}
export function Radios() {
  const [value, set] = useState('1'),
    t = useLabels()
  return (
    <RadioGroup
      label={t('Text size')}
      value={value}
      onChange={set}
      options={[t('Small'), t('Regular'), t('Large')].map((label, i) => ({
        value: String(i),
        label,
      }))}
    />
  )
}
export function Switches() {
  const [value, set] = useState(false),
    [pin, toggle] = useState(true),
    t = useLabels()
  return (
    <div className="demo-stack">
      <div className="demo-line">
        <span>{t('Auto save')}</span>
        <Switch label={t('Auto save')} value={pin} onChange={toggle} />
      </div>
      <div className="demo-line">
        <span>{t('Toggle')}</span>
        <Switch label={t('Toggle')} value={value} onChange={set} />
      </div>
    </div>
  )
}
export function Range({ dual = false }) {
  const [value, set] = useState(dual ? [20, 80] : [65]),
    t = useLabels()
  const label = dual ? t('Visible range') : t('Opacity')
  return (
    <div className="demo-stack">
      <div className="demo-line">
        {label}
        <code>{value.join(' – ')}%</code>
      </div>
      <Slider label={label} minStepsBetweenThumbs={1} value={value} onValueChange={set} />
    </div>
  )
}
export function Segments() {
  const [v, set] = useState('grid'),
    t = useLabels()
  return (
    <SegmentedControl
      label={t('View')}
      options={[
        { label: t('Grid'), icon: <LayoutGrid size={15} />, value: 'grid' },
        { label: t('List'), icon: <List size={15} />, value: 'list' },
      ]}
      value={v}
      onChange={set}
    />
  )
}
export function Pickers({ kind }: { kind: string }) {
  const t = useLabels()
  const [key, set] = useState(0),
    [v, select] = useState(''),
    [open, toggle] = useState(false)
  const groups = [t('Asia'), t('Europe')]
  const options = [
    [t('China'), t('Japan')],
    [t('Germany'), t('France')],
  ]
  if (kind === 'autocomplete')
    return (
      <Autocomplete
        label={t('Find a city')}
        items={['Shanghai', 'Berlin', 'Paris', 'Tokyo', 'London']}
      />
    )
  if (kind === 'select')
    return (
      <SelectField
        label={t('Language')}
        items={["Simplified Chinese", 'English', "Japanese", 'Français']}
      />
    )
  if (kind === 'tree-select')
    return (
      <UI.Popover open={open} onOpenChange={toggle}>
        <UI.PopoverTrigger asChild>
          <Button variant="outline" className="w-full justify-start">
            <Folder />
            {v || t('Select node')}
            <ChevronDown className="ml-auto" />
          </Button>
        </UI.PopoverTrigger>
        <UI.PopoverContent
          className="w-[var(--radix-popover-trigger-width)] p-1"
          aria-label={t('Select node')}
        >
          <UI.Command label={t('Select node')}>
            <UI.CommandInput placeholder={t('Find node')} />
            <UI.CommandList>
              <UI.CommandEmpty>
                <EmptyState compact>{t('No results')}</EmptyState>
              </UI.CommandEmpty>
              {groups.map((g, i) => (
                <UI.CommandGroup key={g} heading={g}>
                  {options[i].map((o) => (
                    <UI.CommandItem
                      key={o}
                      onSelect={() => {
                        select(g + ' / ' + o)
                        toggle(false)
                      }}
                    >
                      {o}
                    </UI.CommandItem>
                  ))}
                </UI.CommandGroup>
              ))}
            </UI.CommandList>
          </UI.Command>
        </UI.PopoverContent>
      </UI.Popover>
    )
  return (
    <div className="demo-pair">
      <SelectField
        items={groups}
        label={t('Region')}
        onValueChange={(v) => set(groups.indexOf(v))}
      />
      <SelectField key={key} label={t('Country')} items={options[key]} />
    </div>
  )
}
export function Dates({
  type,
  range,
  label,
}: {
  type: 'date' | 'time' | 'datetime-local' | 'number'
  range?: boolean
  label: string
}) {
  const [value, set] = useState(
    { date: '2026-04-24', time: '09:30', 'datetime-local': '2026-04-24T09:30', number: '12' }[type],
  )
  return range ? (
    <DateTimeRange type={type} label={label} />
  ) : (
    <DateField type={type} label={label} value={value} onChange={set} />
  )
}
export function Calendar() {
  const [date, set] = useState<Date | undefined>(() => new Date())
  return <UI.Calendar mode="single" selected={date} onSelect={set} />
}
export function Colors({ gradient = false }) {
  const t = useLabels()
  const [value, set] = useState(
    gradient ? 'linear-gradient(120deg, #18181b 0%, #e4b5fa 100%)' : '#18181b',
  )
  return (
    <div className="demo-stack">
      <ColorPicker
        label={gradient ? t('Gradient color') : t('Color')}
        modes={gradient ? 'all' : 'solid'}
        value={value}
        onChange={set}
      />
    </div>
  )
}
export function Groups({ kind }: { kind: string }) {
  const t = useLabels(),
    [index, set] = useState(0)
  const labels = [t('Basics'), t('Style'), t('Publish')]
  const contents = [
    <Input key="name" aria-label={t('Title')} defaultValue="Studio UI" />,
    <SelectField key="style" label={t('Style')} items={['Paper', 'Night']} />,
    <Badge key="state">{t('Ready')}</Badge>,
  ]
  if (kind === 'tab')
    return (
      <Tabs.Root className="demo-stack" defaultValue="0">
        <Tabs.List className="topnav" aria-label={t('Groups')}>
          {labels.map((l, i) => (
            <Tabs.Trigger value={String(i)} key={i}>
              {l}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {contents.map((v, i) => (
          <Tabs.Content value={String(i)} key={i}>
            {v}
          </Tabs.Content>
        ))}
      </Tabs.Root>
    )
  return (
    <div className="demo-stack">
      <div className="flex flex-wrap gap-1">
        {labels.map((l, i) => (
          <Button
            className={kind === 'tag' ? 'rounded-full!' : ''}
            key={i}
            aria-pressed={index === i}
            onClick={() => set(i)}
          >
            {kind === 'step' && <span>{i + 1}.</span>}
            {l}
          </Button>
        ))}
      </div>
      {contents.map((v, i) => (
        <div key={i} hidden={i !== index}>
          {v}
        </div>
      ))}
      {kind === 'step' && (
        <div className="demo-line">
          <Button variant="outline" disabled={!index} onClick={() => set(index - 1)}>
            {t('Back')}
          </Button>
          <Button variant="primary" disabled={index === 2} onClick={() => set(index + 1)}>
            {t('Next')}
          </Button>
        </div>
      )}
    </div>
  )
}
export function Validated() {
  const t = useLabels(),
    [text, set] = useState(''),
    [submitted, submit] = useState(false)
  const valid = text.trim().length > 1
  return (
    <form
      className="demo-stack"
      onSubmit={(e) => {
        e.preventDefault()
        submit(true)
      }}
      onReset={() => {
        submit(false)
        set('')
      }}
    >
      <Field
        label={t('Project name')}
        error={submitted && !valid ? t('At least two characters') : undefined}
      >
        <Input
          aria-invalid={submitted && !valid}
          value={text}
          onChange={(e) => {
            set(e.target.value)
            submit(false)
          }}
          placeholder="Studio"
        />
      </Field>
      <Input type="hidden" name="source" value="gallery" />
      <div className="demo-row">
        <Button variant="primary" type="submit">
          {t('Submit')}
        </Button>
        <Button variant="outline" type="reset">{t('Reset')}</Button>
      </div>
      {submitted && valid && <Alert tone="success">{text} · source = gallery</Alert>}
    </form>
  )
}
export function ObjectForm() {
  const [open, show] = useState(false),
    [name, set] = useState('Studio'),
    [role, pick] = useState('Editor'),
    t = useLabels()
  return (
    <>
      <Button variant="outline" onClick={() => show(true)}>
        {name} · {role}
        <ChevronRight />
      </Button>
      <Modal title={t('Edit object')} open={open} onOpenChange={show}>
        <form
          className="demo-stack p-5"
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            set(String(data.get('name')))
            pick(String(data.get('role')))
            show(false)
          }}
        >
          <Field label={t('Name')}>
            <Input required name="name" defaultValue={name} />
          </Field>
          <SelectField
            name="role"
            label={t('Role')}
            items={['Editor', 'Viewer']}
            defaultValue={role}
          />
          <DialogActions submit confirm={t('Save')} onCancel={() => show(false)} />
        </form>
      </Modal>
    </>
  )
}
export function ListForm({ tree = false }) {
  const t = useLabels(),
    [rows, set] = useState(['Studio', 'Design']),
    [open, toggle] = useState(true)
  const [drag, dragging] = useState<number | null>(null)
  const move = (i: number, j: number) => {
    const next = rows.slice()
    ;[next[i], next[j]] = [next[j], next[i]]
    set(next)
  }
  return (
    <div className="demo-stack">
      {tree && (
        <Button variant="outline" aria-expanded={open} onClick={() => toggle(!open)}>
          <Folder />
          Projects {open ? <ChevronDown /> : <ChevronRight />}
        </Button>
      )}
      {open &&
        rows.map((v, i) => (
          <div
            key={i}
            draggable
            onDragStart={() => dragging(i)}
            onDragEnd={() => dragging(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (drag !== null) move(drag, i)
              dragging(null)
            }}
            className={'demo-line ' + (tree ? 'pl-5' : '')}
          >
            {tree && <File size={15} />}
            <Input
              aria-label={t('Item') + (i + 1)}
              value={v}
              onChange={(e) => set(rows.map((x, k) => (k === i ? e.target.value : x)))}
            />
            <IconButton
              variant="outline"
              size="icon-sm"
              label={t('Move up') + (i + 1)}
              disabled={!i}
              onClick={() => move(i, i - 1)}
            >
              <ArrowUp />
            </IconButton>
            <IconButton
              variant="outline"
              size="icon-sm"
              label={t('Move down') + (i + 1)}
              disabled={i === rows.length - 1}
              onClick={() => move(i, i + 1)}
            >
              <ArrowDown />
            </IconButton>
            <IconButton
              variant="outline"
              size="icon-sm"
              label={t('Remove') + (i + 1)}
              onClick={() => set(rows.filter((_, k) => k !== i))}
            >
              <Trash2 />
            </IconButton>
          </div>
        ))}
      <Button
        variant="outline"
        onClick={() => {
          toggle(true)
          set([...rows, ''])
        }}
      >
        <Plus />
        {tree ? t('Add child') : t('Add item')}
      </Button>
    </div>
  )
}

export function LocalUpload() {
  const t = useLabels(),
    [files, choose] = useState<File[]>([]),
    [preview, show] = useState<{ name: string; image?: string; text?: string }>()
  async function inspect(f: File) {
    if (f.size > 5 * 1024 * 1024) {
      show({
        name: f.name,
        text: t('Preview supports files up to 5 MB'),
      })
      return
    }
    if (/^image\/(png|jpeg|gif|webp)$/.test(f.type)) {
      const r = new FileReader()
      r.onload = () => show({ name: f.name, image: String(r.result) })
      r.readAsDataURL(f)
    } else
      show({
        name: f.name,
        text: f.type.startsWith('text/') ? await f.slice(0, 3000).text() : f.size + ' B',
      })
  }
  return (
    <div className="demo-stack">
      <FilePicker files={files} onChange={choose} />
      <small className="text-center">
        {t('Preview here only. Files stay local.')}
      </small>
      {files.map((f, i) => (
        <div key={i} className="demo-line">
          <Button className="min-w-0 shrink!" onClick={() => inspect(f)}>
            <File />
            <span className="truncate">{f.name}</span>
          </Button>
          <IconButton
            label={t('Remove') + f.name}
            onClick={() => choose(files.filter((x) => x !== f))}
          >
            <X />
          </IconButton>
        </div>
      ))}
      <Modal
        open={!!preview}
        onOpenChange={(v) => {
          if (!v) show(undefined)
        }}
        title={preview?.name || t('Preview')}
      >
        {preview?.image ? (
          <img src={preview.image} alt={preview.name} />
        ) : (
          <pre className="whitespace-pre-wrap break-all p-4">{preview?.text}</pre>
        )}
      </Modal>
    </div>
  )
}

export function HiddenField() {
  const t = useLabels(),
    [result, show] = useState('')
  return (
    <form
      className="demo-stack"
      onSubmit={(e) => {
        e.preventDefault()
        show(JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))))
      }}
    >
      <Input type="hidden" name="source" value="studio" />
      <small className="text-center">
        {t('Hidden values are included in the form data.')}
      </small>
      <Button variant="outline" type="submit">
        {t('Show submitted value')}
      </Button>
      {result && (
        <output>
          <code>{result}</code>
        </output>
      )}
    </form>
  )
}

export function MultiPicker() {
  const t = useLabels(),
    [values, set] = useState(['React'])
  return (
    <UI.Popover>
      <UI.PopoverTrigger asChild>
        <Button variant="outline" className="w-full justify-start">
          <span className="truncate">
            {values.join(', ') || t('Choose frameworks')}
          </span>
          <ChevronDown className="ml-auto" />
        </Button>
      </UI.PopoverTrigger>
      <UI.PopoverContent
        className="w-[var(--radix-popover-trigger-width)] p-3 grid gap-3"
        aria-label={t('Frameworks')}
      >
        {['React', 'TypeScript', 'Tailwind CSS', 'Vite'].map((option) => (
          <Checkbox
            key={option}
            label={option}
            checked={values.includes(option)}
            onCheckedChange={(yes) =>
              set(yes ? [...values, option] : values.filter((v) => v !== option))
            }
          />
        ))}
        <Button variant="secondary" disabled={!values.length} onClick={() => set([])}>
          {t('Clear selection')}
        </Button>
      </UI.PopoverContent>
    </UI.Popover>
  )
}
