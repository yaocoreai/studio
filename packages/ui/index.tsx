import { layerRef, deferDialogEscape, dialogEscape } from './layers'
export { OverlayHost } from './overlay-host'
export { TagInput } from './tag-input'
import { statusIcons, type StatusTone } from './status'
export type { StatusTone } from './status'
import { useTreeSelection } from './tree-selection'
export { useTreeSelection }
import { WindowedItems, focusTreeTarget, windowThreshold } from './windowed-items'
export { WindowedItems } from './windowed-items'
import { GlyphCopy as Copy, GlyphSparkles as Sparkles } from './glyphs'
import { StatusBar } from './workbench'
import { useResources, toFileUri, resourceAddress, aiInstructions, copyText } from '@studio/sdk/react'
export { ResourceLinks } from './resource-links'
export { SchemaForm } from './schema-form'
export { MermaidDiagram, useDiagrams } from './diagrams'
export { documentStyles } from './document-styles'
import { useLabels } from './workbench'
import { DialogPending } from './dialog-actions'
export * from './workbench'
export { ViewState, EmptyState, EmptyState as Empty, ErrorState, LoadingState } from './empty-state'
export { NoticeHost, useNotice, useSaveNotice, type NoticePosition } from './notice'
export { Toast } from 'radix-ui'
export { Menu as DropdownMenu, FileTree as Tree }
import React, { useState, useRef } from 'react'
import {
  DropdownMenu as Menu,
  Dialog,
  Tabs as PrimitiveTabs,
  Tooltip,
  Slot as PrimitiveSlot,
  Select,
  Popover,
  ContextMenu,
  Accordion,
} from 'radix-ui'
import { GlyphGripVertical as GripVertical, GlyphMaximize2 as Maximize2, GlyphMinimize2 as Minimize2, GlyphEllipsis as Ellipsis, GlyphX as X, GlyphCheck as Check, GlyphChevronRight as ChevronRight, GlyphChevronDown as ChevronDown, GlyphFolder as Folder, GlyphFolderOpen as FolderOpen, GlyphFile as File, GlyphFileText as FileText, GlyphFileCode2 as FileCode2, GlyphFileImage as FileImage, GlyphBraces as Braces, GlyphBoxes as Boxes, GlyphFileType2 as FileType2 } from './glyphs'
import * as UI from './shadcn'
export { UI as Shadcn }

import { clsx } from 'clsx'
import { getEmbedRuntime, useEmbedRuntime, useStudio, useTranslation, type Item } from '@studio/sdk/react'
export const Tabs = {
  ...PrimitiveTabs,
  Trigger: UI.TabsTrigger,
  List: UI.TabsList,
  Content: UI.TabsContent,
}
export { Tooltip, Select, Popover, ContextMenu, Accordion, Dialog, Menu }
function EmbeddedHint({ text, children }: { text: string; children: React.ReactElement }) {
  const active = useRef<AbortController | null>(null)
  function close() {
    active.current?.abort()
    active.current = null
  }
  React.useEffect(() => close, [text])
  function show(event: React.SyntheticEvent<HTMLElement>) {
    const anchor = event.currentTarget
    close()
    const controller = active.current = new AbortController()
    const timer = window.setTimeout(() => {
      void getEmbedRuntime()?.ui.hint(anchor, text, controller.signal).catch(() => { if (active.current === controller) close() })
    }, 350)
    controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
  }
  return <PrimitiveSlot.Root onPointerEnter={show} onPointerLeave={close} onFocus={show}
    onBlur={close} onPointerDown={close} onKeyDown={event => { if (event.key === 'Escape') close() }}>
    {children}
  </PrimitiveSlot.Root>
}

export function ActionTooltip({
  label,
  dense = false,
  children,
}: {
  label: string
  dense?: boolean
  children: React.ReactElement
}) {
  const t = useTranslation()
  const state = useEmbedRuntime()
  if (state?.capabilities.includes('hint') && t(label).length <= 500)
    return <EmbeddedHint text={t(label)}>{children}</EmbeddedHint>
  // Avoid a portal per grid cell, or a clipped tooltip in a 38px button frame.
  if (dense || (typeof document !== 'undefined' && document.documentElement.dataset.surface === 'button'))
    return <PrimitiveSlot.Root title={t(label)}>{children}</PrimitiveSlot.Root>
  return (
    <UI.TooltipProvider delayDuration={350} disableHoverableContent>
      <UI.Tooltip>
        <UI.TooltipTrigger asChild>{children}</UI.TooltipTrigger>
        <UI.TooltipContent
          data-action-tooltip=""
          sideOffset={6}
          collisionPadding={6}
          className="pointer-events-none z-[100] max-w-[min(20rem,calc(100vw-12px))] [overflow-wrap:anywhere]"
        >
          {t(label)}
        </UI.TooltipContent>
      </UI.Tooltip>
    </UI.TooltipProvider>
  )
}

/** Inline validation and status text, distinct from transient notifications. */
export function InlineMessage({
  kind, tone, as: Tag = 'div', className, children, ...props
}: React.HTMLAttributes<HTMLElement> & {
  kind: 'alert' | 'status'
  tone?: StatusTone
  as?: 'small' | 'p' | 'span' | 'div'
}) {
  const Icon = tone && statusIcons[tone]
  return (
    <Tag {...props} role={kind} data-tone={tone} className={clsx('wrap-anywhere', tone ? 'ui-status' : kind === 'alert' && 'text-destructive', className)}>
      {Icon && <Icon aria-hidden size={16} />}
      {children}
    </Tag>
  )
}

export function SidebarBackdrop({ onDismiss }: { onDismiss: () => void }) {
  return <div className="shade" aria-hidden="true" onClick={onDismiss} />
}

/** Open the platform picker from an action such as a menu command. */
export function pickFiles(directory: boolean, onSelect: (files: File[]) => void) {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = true
  input.webkitdirectory = directory
  input.onchange = () => {
    if (input.files?.length) onSelect(Array.from(input.files))
  }
  input.click()
}

/** Download already prepared data. No filesystem reads or remote requests. */
export function downloadFile(data: Blob | string, name: string) {
  if (typeof data === 'string' && !data.startsWith('data:')) throw Error('Invalid download data')
  const link = document.createElement('a')
  const url = typeof data === 'string' ? data : URL.createObjectURL(data)
  link.href = url
  link.download = name
  try {
    link.click()
  } finally {
    if (typeof data !== 'string') setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}

/** Use outline for standalone actions. Enable wrap for long labels in narrow containers. */
export function Button({
  tooltip,
  wrap = false,
  variant = 'ghost',
  size,
  className,
  children,
  ...p
}: Omit<React.ComponentProps<typeof UI.Button>, 'variant'> & {
  tooltip?: string | false
  wrap?: boolean
  variant?:
    React.ComponentProps<typeof UI.Button>['variant'] | 'primary' | 'danger' | 'icon' | 'unstyled'
}) {
  const t = useTranslation()
  const hint = tooltip ?? p.title
  const withHint = (button: React.ReactElement) =>
    hint ? <ActionTooltip label={hint}>{button}</ActionTooltip> : button
  delete p.title
  if (variant === 'unstyled')
    return withHint(
      <button type="button" {...p} className={className}>
        {children}
      </button>,
    )
  const style =
    variant === 'primary'
      ? 'default'
      : variant === 'danger'
        ? 'destructive'
        : variant === 'icon'
          ? 'ghost'
          : variant
  return withHint(
    <UI.Button
      type="button"
      {...p}
      variant={style}
      size={size ?? (variant === 'icon' ? 'icon-sm' : 'default')}
      className={clsx(
        'btn',
        variant === 'outline' ? 'outline-btn' : variant,
        hint && 'disabled:pointer-events-auto',
        wrap && 'h-auto min-h-(--studio-control-height) max-w-full whitespace-normal wrap-anywhere',
        className,
      )}
    >
      {p.asChild ? children : React.Children.map(children, (child) =>
        typeof child === 'string' ? t(child.trim()) : child,
      )}
    </UI.Button>,
  )
}
export function IconButton({
  label,
  title,
  ...props
}: React.ComponentProps<typeof Button> & { label: string }) {
  return <Button variant="icon" aria-label={label} tooltip={title || label} {...props} />
}
export function ToolbarAction({badge,children,...props}:React.ComponentProps<typeof IconButton>&{badge?:number}){
 return <IconButton {...props} style={{position:'relative',...props.style}}>
  {children}
  {!!badge&&badge>0&&<span style={{position:'absolute',right:0,top:0,minWidth:14,lineHeight:'14px',borderRadius:8,fontSize:10,color:'var(--primary-foreground)',background:'var(--primary)'}}>{badge>99?'99+':badge}</span>}
 </IconButton>
}
export { useCanvasZoom } from './canvas-zoom'

export function CanvasWindowHeader({
  actions,
  title,
  maximized,
  onToggle,
  closeLabel,
  closeDisabled,
  onClose,
}: {
  actions?: React.ReactNode
  title: string
  maximized: boolean
  onToggle: () => void
  closeLabel: string
  closeDisabled?: boolean
  onClose: () => void
}) {
  return (
    <header>
      <ActionTooltip label={title}>
        <span className="window-grip"><GripVertical size={16} /></span>
      </ActionTooltip>
      <ActionTooltip label={title}>
        <span className="truncate">{title}</span>
      </ActionTooltip>
      {actions}
      <IconButton label={maximized ? 'Restore window' : 'Maximize window'} onClick={onToggle}>
        {maximized ? <Minimize2 /> : <Maximize2 />}
      </IconButton>
      <IconButton disabled={closeDisabled} label={closeLabel} onClick={onClose}>
        <X />
      </IconButton>
    </header>
  )
}

export function Switch({
  label,
  value,
  onChange,
}: {
  label: string
  value: boolean
  onChange: (v: boolean) => void
}) {
  const t = useTranslation()
  return <UI.Switch aria-label={t(label)} checked={value} onCheckedChange={onChange} />
}
export type Action = {
  separator?: boolean
  checked?: boolean
  title: string
  run: () => void
  disabled?: boolean
  children?: Action[]
  submenu?: {
    choices: string[]
    current?: () => Promise<string | undefined>
    select: (value: string) => void
  }
}
function menuParts(context: boolean) {
  return context
    ? {
        Sub: UI.ContextMenuSub,
        SubTrigger: UI.ContextMenuSubTrigger,
        SubContent: UI.ContextMenuSubContent,
        CheckItem: UI.ContextMenuCheckboxItem,
        Item: UI.ContextMenuItem,
        Portal: ContextMenu.Portal,
      }
    : {
        Sub: UI.DropdownMenuSub,
        SubTrigger: UI.DropdownMenuSubTrigger,
        SubContent: UI.DropdownMenuSubContent,
        CheckItem: UI.DropdownMenuCheckboxItem,
        Item: UI.DropdownMenuItem,
        Portal: Menu.Portal,
      }
}
function Submenu({ action, context }: { action: Action; context: boolean }) {
  const { Sub, SubTrigger, SubContent, CheckItem, Portal } = menuParts(context)
  const t = useTranslation()
  const { notice } = useStudio()
  const submenu = action.submenu!
  const [value, setValue] = useState<string>()
  const request = useRef(0)
  return (
    <Sub
      onOpenChange={(open) => {
        const id = ++request.current
        setValue(undefined)
        if (open)
          submenu
            .current?.()
            .then((v) => {
              if (id === request.current) setValue(v)
            })
            .catch((error) => {
              if (id === request.current) notice(error.message, 'error')
            })
      }}
    >
      <SubTrigger disabled={action.disabled}>{t(action.title)}</SubTrigger>
      <Portal>
        <SubContent collisionPadding={10} sideOffset={4} className="z-[81]">
          {submenu.choices.map((choice) => (
            <CheckItem
              key={choice}
              checked={value === choice}
              onSelect={() => {
                if (choice !== value) submenu.select(choice)
              }}
            >
              {t(choice)}
            </CheckItem>
          ))}
        </SubContent>
      </Portal>
    </Sub>
  )
}
// Build menu elements only when the portal mounts, especially in large trees.
function MenuEntries({ items, context }: { items: Action[] | (() => Action[]); context: boolean }) {
  const translate = useTranslation()
  const { Sub, SubTrigger, SubContent, Item, CheckItem, Portal } = menuParts(context)
  return (
    <>
      {(typeof items === 'function' ? items() : items).map((a, i) =>
        a.separator ? (context ? <UI.ContextMenuSeparator key={i}/> : <UI.DropdownMenuSeparator key={i}/>) : a.children?.length ? (
          <Sub key={i}>
            <SubTrigger disabled={a.disabled}>{translate(a.title)}</SubTrigger>
            <Portal>
              <SubContent collisionPadding={10} sideOffset={4} className="z-[81]">
                {a.children.map((child, j) => (
                  <Item key={j} disabled={child.disabled} onSelect={child.run}>
                    {translate(child.title)}
                  </Item>
                ))}
              </SubContent>
            </Portal>
          </Sub>
        ) : a.submenu ? (
          <Submenu context={context} key={i} action={a} />
        ) : a.checked !== undefined ? (
          <CheckItem
            key={i}
            checked={a.checked}
            disabled={a.disabled}
            onSelect={a.run}
            className="pl-2 pr-8 [&>span:first-child]:left-auto [&>span:first-child]:right-2"
          >
            {translate(a.title)}
          </CheckItem>
        ) : (
          <Item key={i} disabled={a.disabled} onSelect={a.run}>
            {translate(a.title)}
          </Item>
        ),
      )}
    </>
  )
}

/**
 * Present the same actions in a toolbar or a context menu. Use a single element as the context trigger.
 * For large lists, pass a function returning nonempty actions when the menu opens. Pass [] to hide it.
 * @example
 * <MoreMenu context items={actions} trigger={<Button>Open</Button>} />
 */
export function MoreMenu({
  items,
  label,
  trigger,
  context = false,
  align = 'end',
  side = 'bottom',
}: {
  items: Action[] | (() => Action[])
  label?: string
  trigger?: React.ReactNode
  context?: boolean
  align?: 'start' | 'end'
  side?: 'top' | 'right' | 'bottom' | 'left'
}) {
  const t = useLabels()
  const state = useEmbedRuntime()
  const pending = useRef<AbortController | null>(null)
  React.useEffect(() => () => pending.current?.abort(), [])
  if (Array.isArray(items) && !items.length) return context ? <>{trigger}</> : null
  if (!context && state?.capabilities.includes('choose') && Array.isArray(items) &&
      items.length <= 40 && items.every(a => !a.disabled && !a.separator && !a.children && !a.submenu &&
        a.checked === undefined && t(a.title).trim() && t(a.title).length <= 100)) {
    const title = label || t('More actions')
    return <PrimitiveSlot.Root aria-haspopup="dialog" onClick={async event => {
      if (event.defaultPrevented) return
      pending.current?.abort()
      const controller = pending.current = new AbortController()
      const index = await getEmbedRuntime()?.ui.choose(event.currentTarget, title,
        items.map(a => t(a.title)), controller.signal).catch(() => null)
      if (!controller.signal.aborted && index != null) items[index]?.run()
    }}>{trigger || <IconButton label={title}><Ellipsis /></IconButton>}</PrimitiveSlot.Root>
  }
  const entries = <MenuEntries items={items} context={context} />
  if (context)
    return (
      <UI.ContextMenu>
        <UI.ContextMenuTrigger asChild>{trigger}</UI.ContextMenuTrigger>
        <UI.ContextMenuContent collisionPadding={10} className="min-w-40 z-[80]">
          {entries}
        </UI.ContextMenuContent>
      </UI.ContextMenu>
    )
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        {trigger || (
          <IconButton label={label || t('More actions')}>
            <Ellipsis />
          </IconButton>
        )}
      </Menu.Trigger>

      <UI.DropdownMenuContent
        align={align}
        side={side}
        sideOffset={5}
        collisionPadding={10}
        className="min-w-40 z-[80]"
      >
        {entries}
      </UI.DropdownMenuContent>
    </Menu.Root>
  )
}
type DialogProps = React.PropsWithChildren<{
  title: React.ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
}>

export function Modal(props: DialogProps & { wide?: boolean }) {
  return <DialogSurface {...props} />
}

type SheetEvents = Pick<
  React.ComponentProps<typeof Dialog.Content>,
  'onPointerDownOutside' | 'onFocusOutside' | 'onInteractOutside' | 'onCloseAutoFocus'
>

/** A side panel sharing Modal focus restoration, Escape and pending-form behavior. */
export function Sheet({ side = 'right', ...props }: DialogProps & SheetEvents & { side?: 'left' | 'right' }) {
  return <DialogSurface {...props} side={side} />
}

function DialogSurface({
  title,
  open,
  onOpenChange,
  children,
  wide = false,
  side,
  onPointerDownOutside,
  onFocusOutside,
  onInteractOutside,
  onCloseAutoFocus,
}: DialogProps & SheetEvents & { wide?: boolean; side?: 'left' | 'right' }) {
  const t = useLabels()
  const translate = useTranslation()
  const before = useRef<HTMLElement | null>(null)
  const [pending, changePending] = React.useReducer(
    (count: number, delta: number) => count + delta,
    0,
  )
  const changeOpen = (next: boolean) => {
    if (!pending || next) onOpenChange(next)
  }
  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="veil" />
        <Dialog.Content
          ref={layerRef}
          onEscapeKeyDown={deferDialogEscape}
          onOpenAutoFocus={(event) => {
            before.current = document.activeElement as HTMLElement
            const dialog = event.target as HTMLElement
            const field =
              dialog.querySelector<HTMLElement>('[data-autofocus]:not(:disabled)') ??
              dialog.querySelector<HTMLElement>(
                'input:not([type=hidden]):not(.hidden):enabled,textarea:enabled',
              )
            // Focusing the close button opens a tooltip which consumes the first Escape.
            event.preventDefault()
            ;(field ?? dialog).focus({ preventScroll: true })
          }}
          onPointerDownOutside={onPointerDownOutside}
          onFocusOutside={onFocusOutside}
          onInteractOutside={onInteractOutside}
          onCloseAutoFocus={(e) => {
            onCloseAutoFocus?.(e)
            if (!e.defaultPrevented && before.current?.isConnected) {
              e.preventDefault()
              before.current.focus()
            }
          }}
          onKeyDown={(e) => {
            if (dialogEscape(e)) {
              e.preventDefault()
              changeOpen(false)
            }
          }}
          data-side={side}
          className={side ? 'modal studio-sheet' : 'modal ' + (wide ? 'wide' : '')}
          aria-describedby={undefined}
        >
          <header>
            <Dialog.Title>{typeof title==='string'?translate(title):title}</Dialog.Title>
            <Dialog.Close asChild>
              <IconButton disabled={!!pending} label={t('Close')}>
                <X />
              </IconButton>
            </Dialog.Close>
          </header>
          <DialogPending.Provider value={changePending}>
            {side ? <div className="grid min-h-0 gap-4 overflow-auto p-5">{children}</div> : children}
          </DialogPending.Provider>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
/** An anchored panel with a shared dismiss layer and viewport bounds. */
export function PopoverPanel({ open, onOpenChange, trigger, label, children }: React.PropsWithChildren<{
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: React.ReactElement
  label: string
}>) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange} modal>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        {/* A click can arrive before the outside listener is attached. */}
        <div aria-hidden="true" onClick={() => onOpenChange(false)}
          className="pointer-events-auto fixed inset-0 z-20 bg-transparent" />
      </Popover.Portal>
      <Popover.Portal>
        <Popover.Content
          ref={layerRef}
          onEscapeKeyDown={deferDialogEscape}
          align="start"
          sideOffset={10}
          collisionPadding={8}
          className="z-30 flex w-[368px] max-w-[calc(100vw-16px)] flex-col rounded-xl border bg-popover p-2.5 text-popover-foreground shadow-lg"
          style={{ maxHeight: 'min(80vh, var(--radix-popover-content-available-height))' }}
          aria-label={label}
          onOpenAutoFocus={event => {
            event.preventDefault()
            if (event.target instanceof HTMLElement) event.target.focus({ preventScroll: true })
          }}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Non-interactive contextual hints. Use the notice service for transient messages. */
export function StatusOverlay({ children }: React.PropsWithChildren) {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 bottom-4 z-50 mx-auto max-w-2xl rounded-xl border bg-background p-3 shadow-lg">
      {children}
    </div>
  )
}
function useIcons() {
  const { registry, iconPaths } = useStudio()
  return { registry, paths: iconPaths }
}
type Icons = ReturnType<typeof useIcons>
type IconProps = { name: string; size?: number; label?: string; children?: React.ReactNode }
export function Icon(props: IconProps) {
  return <Glyph {...props} icons={useIcons()} />
}
function Glyph({ icons, name, size = 18, label, children }: IconProps & { icons: Icons }) {
  const path = icons.paths?.[name]
  if(typeof path!=='string')return children??<File size={size} aria-label={label}/>
  return <svg width={size} height={size} aria-label={label} aria-hidden={!label} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d={path}/></svg>
}
type FileIconProps = { item: Item; open?: boolean; size?: number }
export function FileIcon(props: FileIconProps) {
  return <FileGlyph {...props} icons={useIcons()} />
}
function FileGlyph({ icons, item, open = false, size = 18 }: FileIconProps & { icons: Icons }) {
  const { registry } = icons
  const kind = item.project ? 'project' : item.dir ? 'folder' : 'file'
  const Custom = registry.get(kind + '.icon', { item })[0]?.view
  if (Custom) return <Custom size={size} item={item} />
  const glyph = item.project
    ? Boxes
    : item.dir
      ? open
        ? FolderOpen
        : Folder
      : (
          {
            '.json': Braces,
            '.js': FileCode2,
            '.ts': FileCode2,
            '.md': FileText,
            '.txt': FileText,
            '.png': FileImage,
            '.jpg': FileImage,
            '.css': FileType2,
          } as any
        )[item.ext] || File
  return <Glyph icons={icons} name={item.dir&&open?'folder-open':kind} size={size}>{React.createElement(glyph, {
    size,
    fill: item.dir ? 'var(--yellow)' : 'none',
    className: item.dir ? 'folder-icon' : 'file-icon',
  })}</Glyph>
}
export function Splitter({
  label,
  value,
  set,
  reverse = false,
  min = 196,
  max = 500,
}: {
  label: string
  value: number
  set: (v: number) => void
  reverse?: boolean
  min?: number
  max?: number
}) {
  const start = useRef(0),
    update = (v: number) => set(Math.max(min, Math.min(max, v)))
  return (
    <div
      className={'splitter ' + (reverse ? 'reverse' : '')}
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={0}
      onKeyDown={(e) => {
        if (['ArrowLeft', 'ArrowRight'].includes(e.key))
          update(value + (reverse ? -1 : 1) * (e.key === 'ArrowLeft' ? -12 : 12))
      }}
      onPointerDown={(e) => {
        start.current = e.clientX
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          update(value + (reverse ? -1 : 1) * (e.clientX - start.current))
          start.current = e.clientX
        }
      }}
    />
  )
}
export function FileTree({
  items,
  expanded,
  active,
  selected,
  selection,
  onPick,
  select,
  toggle,
  actions,
  dragFile,
  depth = 0,
  compactRootFiles = false,
  renderBranch,
}: {
  items: Item[]
  expanded: Record<string, Item[]>
  active: string
  selection?: ReturnType<typeof useTreeSelection>
  selected?: Set<string>
  onPick?: (item: Item, multi: boolean) => void
  select: (i: Item) => void
  toggle: (i: Item) => void
  actions: (i: Item) => Action[] | (() => Action[])
  dragFile?: (item: Item, transfer: DataTransfer) => void
  depth?: number
  compactRootFiles?: boolean
  renderBranch?: (item: Item, depth: number) => React.ReactNode
}) {
  const t = useLabels()
  const icons = useIcons()
  const handlers = useRef({ select, selection, onPick, toggle, actions, dragFile })
  React.useLayoutEffect(() => {
    handlers.current = { select, selection, onPick, toggle, actions, dragFile }
  })
  React.useLayoutEffect(() => {
    if (!depth && selection) selection.sync(items, expanded, active)
  }, [items, expanded, depth, selection, active])
  const expandable = (item: Item) =>
    item.dir &&
    (!item.project ||
      item.presentation === 'folder' ||
      (!!renderBranch && item.hostedTree === true))
  const reserveToggle = !compactRootFiles || items.some(expandable)
  function row(index: number, shown = false) {
    const item = items[index]
    const menu = actions(item)
    return (
      <TreeRow
        key={'item:' + item.path}
        item={item}
        icons={icons}
        depth={depth}
        position={index + 1}
        total={items.length}
        folder={expandable(item)}
        shown={shown}
        picked={
          selection?.explicit && selection.selected.size
            ? selection.selected.has(item.path)
            : selected?.size
              ? selected.has(item.path)
              : active === item.path
        }
        reserveToggle={reserveToggle}
        draggable={selection ? selection.eligible(item) : !!dragFile}
        handlers={handlers}
        eager={Array.isArray(menu) ? menu : undefined}
      />
    )
  }
  // Keep expanded branches and hosted trees mounted. Virtualize flat sibling runs.
  const content: React.ReactNode[] = []
  function run(start: number, end: number) {
    if (end - start > windowThreshold) {
      content.push(
        <WindowedItems key={'run:' + start} count={end - start}>
          {(offset) => row(start + offset)}
        </WindowedItems>,
      )
    } else {
      for (let i = start; i < end; i++) content.push(row(i))
    }
  }
  let start = 0
  for (let index = 0; index < items.length; index++) {
    const item = items[index]
    if (!expandable(item) || !Object.hasOwn(expanded, item.path) || !expanded[item.path]) continue
    run(start, index)
    content.push(row(index, true))
    content.push(
      <React.Fragment key={'branch:' + item.path}>
        {item.hostedTree && renderBranch ? (
          renderBranch(item, depth + 1)
        ) : (
          <FileTree
            selection={selection}
            selected={selected}
            onPick={onPick}
            items={expanded[item.path]}
            {...{
              renderBranch,
              expanded,
              active,
              select,
              toggle,
              actions,
              dragFile,
              depth: depth + 1,
            }}
          />
        )}
      </React.Fragment>,
    )
    start = index + 1
  }
  run(start, items.length)
  return (
    <div
      aria-multiselectable={!depth && selection ? true : undefined}
      className={!depth && selection ? 'selectable-tree' : undefined}
      onDragOverCapture={depth ? undefined : selection?.scroll}
      onClick={(e) => {
        if (e.target === e.currentTarget) selection?.clear()
      }}
      {...(!depth && selection ? selection.destination() : {})}
      aria-label={depth ? undefined : t('File tree')}
      role={depth ? 'group' : 'tree'}
    >
      {content}
    </div>
  )
}
type TreeHandlers = Pick<
  React.ComponentProps<typeof FileTree>,
  'selection' | 'select' | 'onPick' | 'toggle' | 'actions' | 'dragFile'
>

// Keep unchanged rows mounted. Event handlers resolve against the last committed tree.
const TreeRow = React.memo(function TreeRow({
  item: i,
  icons,
  depth,
  position,
  total,
  folder,
  shown,
  picked,
  reserveToggle,
  draggable,
  handlers,
  eager,
}: {
  item: Item
  depth: number
  position: number
  total: number
  folder: boolean
  shown: boolean
  picked: boolean
  reserveToggle: boolean
  draggable: boolean
  icons: Icons
  handlers: React.RefObject<TreeHandlers>
  eager?: Action[]
}) {
  const t = useLabels()
  const menu =
    eager ??
    (() => {
      const actions = handlers.current.actions(i)
      return typeof actions === 'function' ? actions() : actions
    })
  return (
    <div
      className="tree-row"
      onContextMenuCapture={() => handlers.current.selection?.context(i)}
      onPointerDownCapture={(e) => {
        if ((e.target as Element).closest('.btn.icon:not(.twist)'))
          handlers.current.selection?.context(i)
      }}
      {...handlers.current.selection?.destination(
        i,
        folder && !shown ? () => handlers.current.toggle(i) : undefined,
      )}
      data-selected={picked}
      style={{ paddingLeft: depth * 13 + 3 }}
      role="treeitem"
      aria-level={depth + 1}
      aria-posinset={position}
      aria-setsize={total}
      aria-label={i.name}
      aria-selected={picked}
      aria-expanded={folder ? shown : undefined}
    >
      {folder ? (
        <IconButton
          label={(shown ? t('Collapse ') : t('Expand ')) + i.name}
          className="twist"
          onClick={() => handlers.current.toggle(i)}
        >
          <ChevronRight size={14} className={shown ? 'rotate-90' : ''} />
        </IconButton>
      ) : reserveToggle ? (
        <span className="w-5 shrink-0" />
      ) : null}
      <MoreMenu
        context
        items={menu}
        trigger={
          <Button
            variant="unstyled"
            className="tree-name"
            data-tree-path={i.path}
            draggable={draggable && (!i.dir || !!handlers.current.selection) && !i.blocked}
            onDragStart={(e) =>
              handlers.current.selection
                ? handlers.current.selection.drag(i, e)
                : handlers.current.dragFile?.(i, e.dataTransfer)
            }
            onDragEnd={() => handlers.current.selection?.endDrag()}
            tooltip={i.name}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && handlers.current.selection) {
                handlers.current.selection.clear()
                e.stopPropagation()
                return
              }
              const nodes = Array.from(
                e.currentTarget
                  .closest('[role=tree]')!
                  .querySelectorAll<HTMLElement>('.tree-name, [data-window-gap]'),
              )
              const idx = nodes.indexOf(e.currentTarget)
              const targets: Record<string, number> = {
                ArrowDown: idx + 1,
                ArrowUp: idx - 1,
                Home: 0,
                End: nodes.length - 1,
              }
              if (Object.hasOwn(targets, e.key)) {
                e.preventDefault()
                focusTreeTarget(nodes[targets[e.key]], e.key === 'End' || e.key === 'ArrowUp')
              }
              if (e.key === 'ArrowRight' && shown) focusTreeTarget(nodes[idx + 1], false)
              if (e.key === 'ArrowLeft' && !shown && depth)
                nodes
                  .slice(0, idx)
                  .reverse()
                  .find(
                    (n) =>
                      n.closest('[role=treeitem]')?.getAttribute('aria-level') === String(depth),
                  )
                  ?.focus()
              if (
                folder &&
                ((!shown && e.key === 'ArrowRight') || (shown && e.key === 'ArrowLeft'))
              )
                handlers.current.toggle(i)
            }}
            onClick={(e) => {
              const { onPick, select, selection } = handlers.current
              if (selection) {
                const add = e.metaKey || e.ctrlKey
                selection.pick(i, add, e.shiftKey, true)
                if (!add && !e.shiftKey) select(i)
                return
              }
              const multi = !!onPick && (e.metaKey || e.ctrlKey)
              onPick?.(i, multi)
              if (!multi) select(i)
            }}
          >
            <FileGlyph icons={icons} item={i} open={shown} />
            <span className="truncate">{i.name}</span>
          </Button>
        }
      />
      <MoreMenu label={i.name + t(' actions')} items={menu} />
    </div>
  )
})
export const Input = (p: React.ComponentProps<'input'>) => (
  <UI.Input {...p} className={clsx('input', p.className)} />
)
export const Toolbar = (p: React.ComponentProps<'div'>) => (
  <div
    role="toolbar"
    onKeyDown={(e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || e.target instanceof HTMLInputElement)
        return
      const buttons = Array.from(
        e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)'),
      )
      if (!buttons.length) return
      e.preventDefault()
      buttons[
        (buttons.indexOf(e.target as HTMLElement) +
          (e.key === 'ArrowLeft' ? -1 : 1) +
          buttons.length) %
          buttons.length
      ].focus()
    }}
    {...p}
    className={clsx('flex items-center gap-1', p.className)}
  />
)
export const Badge = (props: React.ComponentProps<typeof UI.Badge>) => (
  <UI.Badge variant="secondary" {...props} />
)

export * from './controls'
export * from './fields'
export {
  HoverCard,
  Collapsible,
  AlertDialog,
  ScrollArea,
  Menubar,
  NavigationMenu,
  Direction,
  AspectRatio,
  Separator,
  Toggle as ToggleButton,
} from 'radix-ui'

export function PreferenceGroup({
  title,
  children,
  card = true,
  description,
  footer,
}: React.PropsWithChildren<{ title?: string; card?: boolean; description?: string; footer?: string }>) {
  const t = useTranslation()
  return (
    <div className="preference-group min-w-0">
      {(title || description) && (
        <div className="preference-heading">
          {title && <h4 className="text-sm font-semibold">{t(title)}</h4>}
          {description && <div className="preference-note">{t(description)}</div>}
        </div>
      )}
      <div
        className={
          card ? 'preference-card rounded-lg border border-border bg-background px-4' : 'space-y-3'
        }
      >
        {children}
      </div>
      {footer && <div className="preference-note mt-2 px-4">{t(footer)}</div>}
    </div>
  )
}

/** A setting with its description and controls kept together at narrow widths. */
export function PreferenceRow({
  label,
  description,
  htmlFor,
  compact = false,
  children,
}: React.PropsWithChildren<{
  label: string
  description?: string | React.ReactElement
  htmlFor?: string
  compact?: boolean
}>) {
  const t = useTranslation()
  return (
    <div className="setting preference-row" data-compact={compact || undefined}>
      <div className="preference-label">
        {htmlFor ? <label htmlFor={htmlFor}>{t(label)}</label> : <span>{t(label)}</span>}
        {description && <small>{typeof description === 'string' ? t(description) : description}</small>}
      </div>
      <div className="preference-control">{children}</div>
    </div>
  )
}

export function PreferenceSwitch({
  label, value, onChange, description,
}: React.ComponentProps<typeof Switch> & { description?: string }) {
  return (
    <PreferenceRow label={label} description={description}>
      <Switch label={label} value={value} onChange={onChange} />
    </PreferenceRow>
  )
}

type OrderedEntry = { id: string; title?: string }
export function ordered<T extends OrderedEntry>(
  items: T[],
  layout?: { order?: string[]; hidden?: string[] },
  includeHidden = false,
) {
  const order = Array.isArray(layout?.order) ? layout.order : []
  const rank = (item: T) => (order.includes(item.id) ? order.indexOf(item.id) : order.length)
  return items
    .filter((i) => includeHidden || !Array.isArray(layout?.hidden) || !layout.hidden.includes(i.id))
    .sort((a, b) => rank(a) - rank(b))
}
export function OrderSettings({
  items,
  configKey,
  keepOne = false,
  showReset = true,
}: {
  items: OrderedEntry[]
  configKey: string
  keepOne?: boolean
  showReset?: boolean
}) {
  const { config, configure } = useStudio()
  const t = useTranslation()
  const layout = config[configKey] || {}
  const visible = ordered(items, layout)
  const rows = ordered(items, layout, true)
  function move(index: number, step: number) {
    const order = rows.map((i) => i.id)
    order.splice(index + step, 0, ...order.splice(index, 1))
    configure(configKey, { ...layout, order })
  }
  return (
    <div>
      {rows.map((row, i) => (
        <div className="setting flex-wrap gap-2" key={row.id}>
          <label className="ui-choice min-w-20 flex-1">
            <UI.Checkbox
              checked={visible.includes(row)}
              disabled={keepOne && visible.length === 1 && visible.includes(row)}
              onCheckedChange={(checked) =>
                configure(configKey, {
                  ...layout,
                  hidden:
                    checked === true
                      ? (layout.hidden || []).filter((key: string) => key !== row.id)
                      : [...(layout.hidden || []), row.id],
                })
              }
            />
            <span className="whitespace-normal wrap-anywhere">{t(row.title || row.id)}</span>
          </label>
          <div className="preference-control">
            <Button variant="outline" disabled={!i} onClick={() => move(i, -1)}>
              Move up
            </Button>
            <Button variant="outline" disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
              Move down
            </Button>
          </div>
        </div>
      ))}
      {showReset && (
        <Button variant="outline" className="mt-2" onClick={() => configure(configKey, {})}>
          Reset layout
        </Button>
      )}
    </div>
  )
}
export { CodeEditor, preloadCodeEditor } from './code-editor'

export function ProductLogo({ label, src }: { label?: string; src?: string }) {
  return (
    <span
      className="product-logo"
      style={src ? {maskImage:'url('+JSON.stringify(src)+')'} : undefined}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  )
}
export { ProjectCover } from './project-cover'

export function Disclosure({
  title,
  children,
  defaultOpen = false,
  lazy = false,
}: React.PropsWithChildren<{ title: React.ReactNode; defaultOpen?: boolean; lazy?: boolean }>) {
  return (
    <UI.Collapsible
      defaultOpen={defaultOpen}
      className="w-full min-w-0 rounded-md border border-border bg-background"
    >
      <UI.CollapsibleTrigger
        type="button"
        className="flex min-h-10 w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-start text-sm font-medium transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[state=open]:rounded-b-none data-[state=open]:bg-muted/40 [&[data-state=open]>svg]:rotate-180"
      >
        <span>{title}</span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none"
        />
      </UI.CollapsibleTrigger>
      <UI.CollapsibleContent
        forceMount={lazy ? undefined : true}
        className="min-w-0 border-t border-border p-4 data-[state=closed]:hidden"
      >
        {children}
      </UI.CollapsibleContent>
    </UI.Collapsible>
  )
}

export { GlobalPrompt, PromptHost } from './global-prompt'
export { ConfirmDialog, DialogActions, DialogForm } from './dialog-actions'
export { ViewerSwitcher } from './viewer-switcher'
export { QuickList, ShortcutBadge } from './quick-list'

export { useCanvasElements } from './canvas-elements'
export { readCanvasLines, resolveLines, lineBounds, type CanvasLine } from './canvas-lines'

/** Separate non-empty groups without changing provider order. */
export function menuGroups(...groups: Action[][]): Action[] {
  return groups.filter(group => group.length).flatMap((group, i) =>
    i ? [{ title: '', separator: true, run() {} }, ...group] : group)
}

export function resourceCopyActions(item: Item, root: string, copy: (text: string) => void, batch?: string[]): Action[] {
  const address = resourceAddress(item, root)
  if (!address) return []
  const action = (title: string, value: string): Action => ({ title, run: () => copy(value) })
  if (batch && batch.length > 1) return [
    action('Copy AI instructions', aiInstructions(...batch)),
    action('Copy Studio address', batch.join('\n')),
  ]
  return [
    action('Copy AI instructions', aiInstructions(address.uri)),
    { title: 'Copy address', run() {}, children: [
      action('Copy file name', item.name),
      ...(address.relative ? [action('Copy relative path', address.relative)] : []),
      ...(address.absolute ? [action('Copy absolute path', address.absolute)] : []),
      action('Copy Studio address', address.uri),
    ] },
  ]
}

/** Shared status surface. The viewer supplies the reveal command and format-specific indicators. */
export function ResourceStatus({item, reveal, selectionUri, children}: React.PropsWithChildren<{item: Item; selectionUri?: string; reveal?: () => void}>) {
  const s = useStudio()
  const t = useLabels()
  const target = resourceAddress(item, s.root)
  const copy = (value: string) => copyText(value).then(() => s.notice(t('Copied'), 'success'), e => s.notice(e.message, 'error'))
  const path = target?.relative ?? item.path
  const [ai, addresses] = resourceCopyActions(item, s.root, copy)
  return <StatusBar>
    <FileIcon item={item} size={14}/>
    <Button size="xs" className="min-w-0 shrink justify-start font-normal" tooltip={target?.absolute ?? path}
      disabled={!target} onClick={reveal ?? (() => target && copy(target.uri))}>
      <span className="truncate">{path.slice(0, -item.name.length)}</span><span className="max-w-full truncate">{item.name}</span>
    </Button>
    {target && <>
      <MoreMenu items={selectionUri ? [{title:'Copy selection location',run:()=>copy(selectionUri)},...addresses.children ?? []] : addresses.children ?? []}
        trigger={<IconButton size="xs" label={t('Copy address')}><Copy size={14}/></IconButton>}/>
      <IconButton size="xs" label={t('Copy AI instructions')} title={selectionUri ? t('Copy selection AI instructions') : undefined} onPointerDown={event=>{if(selectionUri) event.preventDefault()}} onClick={selectionUri ? ()=>copy(aiInstructions(selectionUri)) : ai.run}><Sparkles size={14}/></IconButton>
    </>}
    <div className="ml-auto flex min-w-0 items-center gap-3 overflow-x-auto whitespace-nowrap [&>*]:shrink-0">{children}</div>
  </StatusBar>
}

export function ResourceProperties({item, close, children}:React.PropsWithChildren<{item:Item; close:()=>void}>) {
  const s = useStudio()
  const t = useLabels()
  const target = resourceAddress(item, s.root)
  const copy = (value: string) => copyText(value).then(() => s.notice(t('Copied'), 'success'), e => s.notice(e.message, 'error'))
  const resources = useResources()
  const [meta,setMeta] = useState<{size?:number;modified?:number}>()
  React.useEffect(()=>{
    setMeta(undefined)
    if(!target?.absolute) return
    const controller = new AbortController()
    resources.call('stat',toFileUri(target.absolute),{},controller.signal).then(result=>{
      if(!controller.signal.aborted) setMeta(result as typeof meta)
    }).catch(()=>{})
    return ()=>controller.abort()
  },[target?.absolute])
  return <Sheet title={t('Properties')} open onOpenChange={open=>{if(!open) close()}}>
    <div className="grid min-w-0 gap-4 text-sm wrap-anywhere">
      <strong className="flex items-center gap-2"><FileIcon item={item}/>{item.name}</strong>
      {item.guarded && <span>{t('Protected fields')}</span>}
      {meta?.size !== undefined && <span>{t('File size')} · {meta.size.toLocaleString()} B</span>}
      {meta?.modified && <span>{t('Modified')} · {new Date(meta.modified).toLocaleString()}</span>}
      {target && <code>studio://{target.uri.split('/')[2]}</code>}
      <span>{item.projectType ?? item.ext} {item.readOnly || s.readonly ? t('Read only') : null}</span>
      {target && <>
        {[target.relative,target.absolute,target.uri].map((value,i)=>value && <div key={i} className="flex items-center gap-2">
          <code className="min-w-0 flex-1 whitespace-pre-wrap">{value}</code>
          <IconButton label={t(['Copy relative path','Copy absolute path','Copy Studio address'][i])} onClick={()=>copy(value)}><Copy/></IconButton>
        </div>)}
        <Button variant="outline" onClick={()=>copy(aiInstructions(target.uri))}>{t('Copy AI instructions')}</Button>
      </>}
      {children}
    </div>
  </Sheet>
}

/** A selectable tile with separate open, selection and menu targets. */
export function SelectableCard({
  label, preview, checked, onCheckedChange, onOpen, actions, compact = false, disabled = false,
}: {
  label: string
  preview: React.ReactNode
  checked: boolean
  onCheckedChange: (next: boolean) => void
  onOpen: () => void
  actions: Action[]
  compact?: boolean
  disabled?: boolean
}) {
  const t = useLabels()
  const open = (
    <Button variant="unstyled" className="ui-tile-open" disabled={disabled}
      aria-label={label} tooltip={label} onClick={onOpen}>
      <span className="ui-tile-media">{preview}</span>
      <span className="truncate">{label}</span>
    </Button>
  )
  return (
    <div className="ui-tile" data-compact={compact} data-checked={checked}>
      <MoreMenu context items={actions} trigger={open} />
      <UI.Checkbox className="ui-tile-check" aria-label={t('Select') + ' ' + label}
        checked={checked} disabled={disabled} onCheckedChange={value => onCheckedChange(value === true)} />
      <div className="ui-tile-actions">
        <MoreMenu items={actions} label={label + t(' actions')} />
      </div>
    </div>
  )
}

export * from './table'
export * from './data'
export { AppForm, AppForm as Form } from './form/form'
export { AppTable as DataTable } from './table'
export { AppDataView as DataView, AppDataToolbar as DataToolbar, AppDataFilterForm as DataFilterForm, AppDataPagination as DataPagination } from './data'
export { FormControlLayer } from './form/registry-context'
export type * from './form/types'
export { readDataFilterSearch, writeDataFilterSearch } from './data/data-filter-search'

export { defineAppForm, defineAppFormRegistration } from './form/registry'
export { lazyFormControl } from './form/lazy-control'
export { validateDataFilterValues } from './data/data-filter-validation'

export * from './glyphs'
export { AppearanceSettings } from './appearance-settings'
export { SettingsPanel, SettingControl } from './settings-panel'
export {WorkbenchPopover} from './workbench-popover'
