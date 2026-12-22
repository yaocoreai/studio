import { useState } from 'react'
import { useStudio } from '@studio/sdk'
import {
  ConfirmDialog,
  AspectRatio,
  Alert,
  Avatar,
  Badge,
  Button,
  Disclosure,
  Dialog,
  Direction,
  HoverCard,
  IconButton,
  Input,
  Modal,
  SelectField,
  Progress,
  ScrollArea,
  Separator,
  Skeleton,
  Slider,
  Spinner,
  Switch,
  Table,
  Shadcn as UI,
  Toolbar,
  useLabels,
} from '@studio/ui'
import {
  ArrowLeft,
  ArrowRight,
  Bold,
  Check,
  ChevronRight,
  Globe,
  Italic,
  LayoutGrid,
  Palette,
  Plus,
  Settings,
  Star,
  Trash2,
  Underline,
  X,
} from 'lucide-react'

export function Buttons() {
  const t = useLabels(),
    s = useStudio(),
    [saved, set] = useState(false)
  return (
    <>
      <Button variant="primary" onClick={() => set(!saved)}>
        {saved ? <Check /> : <Plus />}
        {saved ? t('Added') : t('Create')}
      </Button>
      <Button variant="outline" onClick={() => s.notice(t('Done'))}>
        {t('Secondary')}
      </Button>
      <Button variant="secondary">{t('Secondary action')}</Button>
      <Button variant="danger">{t('Delete')}</Button>
      <Button variant="link">{t('Link')}</Button>
      <Button variant="unstyled" onClick={() => s.notice(t('Done'))}>
        {t('Unstyled button')}
      </Button>
      <Button disabled>{t('Disabled')}</Button>
    </>
  )
}
export function Tools() {
  const t = useLabels(),
    [on, set] = useState(false)
  return (
    <Toolbar className="demo-tools" aria-label={t('Demo toolbar')}>
      <UI.Toggle size="sm" aria-label={t('Bold')}>
        <Bold />
      </UI.Toggle>
      <UI.Toggle size="sm" aria-label={t('Italic')}>
        <Italic />
      </UI.Toggle>
      <UI.Toggle size="sm" aria-label={t('Underline')}>
        <Underline />
      </UI.Toggle>
      <UI.Separator orientation="vertical" className="w-px h-5 bg-[var(--line)]" />
      <IconButton label={t('Favorite')} aria-pressed={on} onClick={() => set(!on)}>
        <Star fill={on ? 'currentColor' : 'none'} />
      </IconButton>
    </Toolbar>
  )
}
export function Notifications() {
  const t = useLabels(),
    s = useStudio()
  return (
    <div className="demo-stack">
      <Alert tone="success">{t('Changes saved')}</Alert>
      <Alert tone="warning">{t('Storage almost full')}</Alert>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => s.notice(t('Notification'))}>
          {t('Send notification')}
        </Button>
        <Button onClick={() => s.notice(t('Changes saved'), 'success')}>
          {t('Success toast')}
        </Button>
        <Button onClick={() => s.notice(t('Unsaved changes'), 'warning')}>
          {t('Warning toast')}
        </Button>
        <Button onClick={() => s.notice(t('Save failed. Try again.'), 'error')}>
          {t('Error toast')}
        </Button>
      </div>
    </div>
  )
}
export function Identity() {
  const t = useLabels(),
    [visible, set] = useState(true)
  return (
    <>
      <UI.HoverCard openDelay={150}>
        <UI.HoverCardTrigger asChild>
          <Button>
            <Avatar name="JD" />
            Jamie Doe
          </Button>
        </UI.HoverCardTrigger>

        <UI.HoverCardContent className="p-4">Jamie · Studio Design</UI.HoverCardContent>
      </UI.HoverCard>
      {visible ? (
        <div className="demo-row">
          <Badge>{t('Collaborator')}</Badge>
          <IconButton label={t('Remove tag')} onClick={() => set(false)}>
            <X />
          </IconButton>
        </div>
      ) : (
        <Button onClick={() => set(true)}>{t('Restore tag')}</Button>
      )}
    </>
  )
}
export function Loading() {
  const t = useLabels()
  return (
    <div className="demo-line w-full">
      <Spinner label={t('Loading')} />
      <div className="demo-stack">
        <Skeleton className="w-2/3" />
        <Skeleton />
      </div>
    </div>
  )
}
export function SheetDemo({ bottom = false }) {
  const t = useLabels(),
    [open, set] = useState(false),
    [mode, pick] = useState(0)
  const title = bottom ? t('Drawer') : t('Side sheet')
  if (bottom)
    return (
      <UI.Drawer open={open} onOpenChange={set}>
        <UI.DrawerTrigger asChild>
          <Button variant="outline">
            {title}
            <ChevronRight />
          </Button>
        </UI.DrawerTrigger>
        <UI.DrawerContent>
          <div className="mx-auto w-full max-w-sm p-5 grid gap-4">
            <UI.DrawerTitle>{t('Export settings')}</UI.DrawerTitle>
            <UI.DrawerDescription>
              {t('Choose an export format')}
            </UI.DrawerDescription>
            <SelectField
              className="w-full"
              label={t('Export format')}
              items={['PDF', 'Markdown', 'HTML']}
            />
            <UI.DrawerClose asChild>
              <Button variant="primary">{t('Done')}</Button>
            </UI.DrawerClose>
          </div>
        </UI.DrawerContent>
      </UI.Drawer>
    )
  return (
    <Dialog.Root open={open} onOpenChange={set}>
      <Dialog.Trigger asChild>
        <Button variant="outline">
          {title}
          <ChevronRight />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="veil" />
        <Dialog.Content className={'demo-sheet ' + (bottom ? 'bottom' : 'right')}>
          <div className="demo-line">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <IconButton label={t('Close')}>
                <X />
              </IconButton>
            </Dialog.Close>
          </div>
          <Dialog.Description>
            {t('Switch the content state below')}
          </Dialog.Description>
          <div className="demo-row">
            {[t('Content'), t('Loading'), t('Error')].map((v, i) => (
              <Button key={v} aria-pressed={mode === i} onClick={() => pick(i)}>
                {v}
              </Button>
            ))}
          </div>
          {mode === 0 ? (
            <Input aria-label={t('Name')} defaultValue="Studio" />
          ) : mode === 1 ? (
            <Loading />
          ) : (
            <Alert tone="warning">{t('Could not load')}</Alert>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function ConfirmDemo() {
  const [open, set] = useState(false),
    [done, finish] = useState(false),
    t = useLabels()
  return (
    <>
      <Button variant="outline" onClick={() => (done ? finish(false) : set(true))}>
        {done ? <ArrowLeft /> : <Trash2 />}
        {done ? t('Undo') : t('Remove sample')}
      </Button>
      {open && (
        <ConfirmDialog
          destructive
          title={t('Remove sample?')}
          confirm={t('Confirm')}
          onCancel={() => set(false)}
          onConfirm={() => {
            finish(true)
            set(false)
          }}
        >
          {t('Only this preview will change.')}
        </ConfirmDialog>
      )}
    </>
  )
}
export function Carousel() {
  const t = useLabels()
  return (
    <UI.Carousel className="w-[calc(100%-5rem)] max-w-64" opts={{ loop: true }}>
      <UI.CarouselContent>
        {['Aa', 'Bb', 'Cc'].map((text, i) => (
          <UI.CarouselItem key={text}>
            <UI.AspectRatio
              ratio={2.6}
              className="demo-art"
              style={{ background: ['#e4e4e7', '#d4d4d8', '#a1a1aa'][i] }}
            >
              <span>{text}</span>
              <b>0{i + 1} / 03</b>
            </UI.AspectRatio>
          </UI.CarouselItem>
        ))}
      </UI.CarouselContent>
      <UI.CarouselPrevious className="-left-9" aria-label={t('Previous slide')} />
      <UI.CarouselNext className="-right-9" aria-label={t('Next slide')} />
    </UI.Carousel>
  )
}
export function Challenge() {
  const t = useLabels(),
    [n, set] = useState([0]),
    [ok, finish] = useState(false)
  return (
    <div className="demo-stack">
      <div className="relative h-12 rounded-md bg-[var(--paper)]">
        <span className="absolute top-2 left-[70%] h-8 w-8 rounded border-2 border-dashed" />
        <span
          className="absolute top-2 w-8 h-8 rounded bg-[var(--blue)]"
          style={{ left: n[0] * 0.9 + '%' }}
        />
      </div>
      <Slider
        label={t('Slider challenge')}
        value={n}
        onValueChange={(v) => {
          set(v)
          finish(false)
        }}
        onValueCommit={(v) => finish(Math.abs(v[0] * 0.9 - 70) < 3)}
      />
      <small role="status">
        {ok ? t('Aligned') : t('Move the block to the outline')}
      </small>
    </div>
  )
}
export function ScrollDemo() {
  const [cut, set] = useState(false),
    t = useLabels()
  return (
    <ScrollArea.Root className="h-32 w-full">
      <ScrollArea.Viewport className="h-full w-full">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="demo-line border-b border-[var(--line)] py-1">
            <span style={{ opacity: i === 0 && cut ? 0.55 : 1 }}>
              Studio-{String(i + 1).padStart(2, '0')}.pdf
            </span>
            {i === 0 ? (
              <Button onClick={() => set(!cut)}>
                {cut ? t('Undo cut') : t('Cut')}
              </Button>
            ) : (
              <Badge>PDF</Badge>
            )}
          </div>
        ))}
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar orientation="vertical" className="w-1">
        <ScrollArea.Thumb className="rounded bg-[var(--muted)]" />
      </ScrollArea.Scrollbar>
    </ScrollArea.Root>
  )
}
export function Collapsing() {
  const t = useLabels(),
    [rtl, set] = useState(false)
  return (
    <Direction.Provider dir={rtl ? 'rtl' : 'ltr'}>
      <div dir={rtl ? 'rtl' : 'ltr'} className="demo-stack">
        <div className="demo-line">
          <Button aria-pressed={rtl} onClick={() => set(!rtl)}>
            <Globe />
            {rtl ? 'RTL' : 'LTR'}
          </Button>
          <kbd>⌘ K</kbd>
        </div>
        <Disclosure title={t('Show guide')}>
          {t('Change reading direction to preview the layout.')}
        </Disclosure>
      </div>
    </Direction.Provider>
  )
}

export function SplitExample() {
  const t = useLabels()
  return (
    <div className="w-full h-32 rounded-lg border overflow-hidden">
      <UI.ResizablePanelGroup orientation="horizontal">
        <UI.ResizablePanel defaultSize="35%" className="bg-muted">
          <div className="grid place-items-center h-full">{t('Files')}</div>
        </UI.ResizablePanel>
        <UI.ResizableHandle withHandle aria-label={t('Resize panels')} />
        <UI.ResizablePanel>
          <div className="grid place-items-center h-full">{t('Preview')}</div>
        </UI.ResizablePanel>
      </UI.ResizablePanelGroup>
    </div>
  )
}
