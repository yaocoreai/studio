import { useState } from 'react'
import { useStudio, readStream, writeStream } from '@studio/sdk/react'
import {
  DialogActions,
  ConfirmDialog,
  PopoverPanel,
  StatusOverlay,
  Button,
  Table,
  Progress,
  Breadcrumb,
  StatusBar,
  CommandPalette,
  Shadcn as UI,
  useLabels,
  Badge,
  Input,
  Sidebar,
  SplitPane,
  FileTree,
  WindowedItems,
  Tabs,
  MoreMenu,
  ViewerSwitcher,
  Modal,
} from '@studio/ui'
import { GlyphChevronDown as ChevronDown, GlyphCommand as Command, GlyphUpload as Upload, GlyphMousePointer2 as MousePointer2, GlyphInfo as Info, GlyphPanelsTopLeft as PanelsTopLeft, GlyphFolderOpen as FolderOpen, GlyphFileText as FileText } from '@studio/ui'

export function Menus() {
  const t = useLabels(),
    s = useStudio()
  const [choice, pick] = useState('one')
  const [viewer, choose] = useState('markdown')
  const label = t('Sample action')
  return (
    <>
      <UI.Select value={choice} onValueChange={pick}>
        <UI.SelectTrigger aria-label={t('Options')}>
          <UI.SelectValue />
        </UI.SelectTrigger>
        <UI.SelectContent>
          {['one', 'two', 'three'].map((k, i) => (
            <UI.SelectItem key={k} value={k}>
              {t('Option {count}').replace('{count}', String(i + 1))}
            </UI.SelectItem>
          ))}
        </UI.SelectContent>
      </UI.Select>
      <MoreMenu
        context
        trigger={
          <Button variant="outline" onClick={() => s.notice(t('Right-click to open'))}>
            <MousePointer2 />
            {t('Context menu')}
          </Button>
        }
        items={[{ title: label, run: () => s.notice(label) }]}
      />
      <ViewerSwitcher
        item={{
          path: 'example.md',
          name: 'example.md',
          dir: false,
          ext: '.md',
          viewer,
        }}
        onChoose={(_, id) => choose(id)}
      />
      <MoreMenu
        items={[
          {
            title: t('Show toast'),
            run: () => s.notice(t('Notification')),
          },
        ]}
      />
    </>
  )
}

export function Layers() {
  const t = useLabels(),
    s = useStudio()
  const info = t('Details')
  const [open, setOpen] = useState(false)
  const [hint, setHint] = useState(false)
  const [review, setReview] = useState(false)
  return (
    <>
      <Button variant="outline" tooltip={info} onClick={() => s.notice(info)}>
        <Info />
        {t('Hint')}
      </Button>
      <PopoverPanel
        label={info}
        open={open}
        onOpenChange={setOpen}
        trigger={<Button variant="outline"><PanelsTopLeft />{t('Popover')}</Button>}
      >
        <b>{info}</b>
        <p className="mt-1">Studio UI · shadcn/ui</p>
        <Button onClick={() => setReview(true)}>{t('Open dialog')}</Button>
        {review && <ConfirmDialog title={t('Example dialog')} confirm={t('Confirm')}
          onCancel={() => setReview(false)} onConfirm={() => {
            setReview(false)
            s.notice(t('Done'), 'success')
          }}>{t('Press Esc to return')}</ConfirmDialog>}
      </PopoverPanel>
      <Button aria-pressed={hint} onClick={() => setHint(!hint)}>StatusOverlay</Button>
      {hint && <StatusOverlay>{info}</StatusOverlay>}
    </>
  )
}

export function Dialogs() {
  const t = useLabels(),
    s = useStudio()
  const [open, show] = useState(false),
    [palette, commands] = useState(false)
  return (
    <>
      <Button variant="primary" onClick={() => show(true)}>
        {t('Open dialog')}
      </Button>
      <Button variant="outline" onClick={() => commands(true)}>
        <Command />
        {t('Commands')}
      </Button>
      <CommandPalette
        open={palette}
        onOpenChange={commands}
        items={[
          {
            title: t('Sample action'),
            run: () => s.notice(t('Done')),
          },
          { title: t('Open dialog'), run: () => show(true) },
        ]}
      />
      <Modal open={open} onOpenChange={show} title={t('Example dialog')}>
        <div className="p-5 space-y-5">
          <p>{t('Press Esc to return')}</p>
          <DialogActions
            confirm={t('Confirm')}
            onCancel={() => show(false)}
            onConfirm={() => {
              show(false)
              s.notice(t('Done'), 'success')
            }}
          />
        </div>
      </Modal>
    </>
  )
}

export function Disclosure() {
  const t = useLabels()
  return (
    <UI.Accordion className="w-full" type="single" collapsible>
      <UI.AccordionItem value="demo">
        <UI.AccordionTrigger>
          <span className="flex items-center gap-2">
            <FolderOpen size={16} />
            {t('Expand details')}
          </span>
        </UI.AccordionTrigger>

        <UI.AccordionContent>
          {t('This is the expanded content.')}
        </UI.AccordionContent>
      </UI.AccordionItem>
    </UI.Accordion>
  )
}

export function Tasks() {
  const t = useLabels()
  return (
    <Table
      caption={t('Tasks')}
      columns={[t('Name'), t('Progress'), t('Status')]}
      rows={[
        [
          t('Design'),
          <Progress label={t('Details')} value={100} />,
          <Badge>{t('Done')}</Badge>,
        ],
        [
          t('Prototype'),
          <Progress label={t('Prototype progress')} value={65} />,
          <Badge>{t('In progress')}</Badge>,
        ],
        [
          t('Documentation'),
          <Progress label={t('Documentation progress')} value={20} />,
          <Badge>{t('In progress')}</Badge>,
        ],
      ]}
    />
  )
}

export function PathDemo() {
  const t = useLabels(),
    s = useStudio()
  return (
    <Breadcrumb
      label={t('Breadcrumbs')}
      items={['Studio', t('Documents'), 'Studio.md'].map((title) => ({
        title,
        run: () => s.notice(title),
      }))}
    />
  )
}

export function Workbench() {
  const s = useStudio(),
    t = useLabels()
  const [expanded, toggle] = useState(false),
    [active, select] = useState('')
  const folder = {
    name: t('Documents'),
    path: 'docs',
    dir: true,
    ext: '',
  }
  const child = {
    name: 'Studio-explorer-long-file-name.md',
    path: 'docs/a.md',
    dir: false,
    ext: '.md',
  }
  return (
    <Tabs.Root className="gallery-workbench" defaultValue="files">
      <Tabs.List className="topnav" aria-label={t('Examples')}>
        <Tabs.Trigger value="files">{t('Files')}</Tabs.Trigger>
        <Tabs.Trigger value="form">{t('Form')}</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="files">
        <SplitPane
          label={t('Demo splitter')}
          left={
            <Sidebar label={t('Demo sidebar')}>
              <FileTree
                items={[folder]}
                expanded={expanded ? { docs: [child] } : {}}
                active={active}
                select={(i) => select(i.path)}
                toggle={() => toggle(!expanded)}
                actions={(i) => [
                  {
                    title: t('Inspect'),
                    run: () => s.notice(i.path),
                  },
                ]}
              />
            </Sidebar>
          }
        >
          <div className="flex h-full min-h-0 flex-col gap-2 text-sm">
            <div className="flex items-center gap-2"><FileText />{active || t('Select a file')}</div>
            <div className="min-h-0 flex-1 overflow-auto">
              <WindowedItems count={500}>
                {index => <div className="flex h-8 items-center" key={index}>sample-{index+1}.md</div>}
              </WindowedItems>
            </div>
          </div>
        </SplitPane>
      </Tabs.Content>
      <Tabs.Content value="form" className="p-4">
        <Input aria-label={t('Sample')} placeholder={t('Sample')} />
      </Tabs.Content>
    </Tabs.Root>
  )
}

export function Transfer() {
  const t = useLabels()
  const [status, set] = useState('')
  return (
    <div className="grid gap-3 text-sm">
      <label className="grid gap-2 cursor-pointer rounded-md border border-dashed p-4">
        <Upload size={17} />
        {t('Import and verify a new file')}
        <Input
          type="file"
          onChange={async (e) => {
            const file = e.currentTarget.files?.[0]
            if (!file) return
            try {
              const result = await writeStream(file.name, file)
              const r = await readStream(file.name)
              const reader = r.stream.getReader()
              let size = 0
              while (true) {
                const { done, value } = await reader.read()
                if (done) break
                size += value.byteLength
              }
              if (size !== file.size || r.revision !== result.revision)
                throw Error(t('File changed'))
              set(file.name + ' · ' + size)
            } catch (error) {
              set(String(error))
            }
          }}
        />
      </label>
      <StatusBar>
        {status || t('Writes to the current folder')}
      </StatusBar>
    </div>
  )
}
