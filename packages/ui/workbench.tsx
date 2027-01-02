import { EmptyState } from './empty-state'
import * as UI from './shadcn'
import React, { useState } from 'react'
import { useStudio, useTranslation } from '@studio/sdk/react'
import { Button, Input, Modal, Splitter, type Action } from './index'
export function useLabels() {
  const translate = useTranslation()
  return (key: string, fallback?: string) => {
    const label = translate(key)
    return label === key && fallback ? translate(fallback) : label
  }
}
export function Table({
  caption,
  columns,
  rows,
}: {
  caption: string
  columns: string[]
  rows: React.ReactNode[][]
}) {
  const t = useLabels()
  return (
    <UI.Table className="w-full text-start">
      <caption>{caption}</caption>
      <UI.TableHeader>
        <UI.TableRow>
          {columns.map((c, i) => (
            <UI.TableHead className="text-start" scope="col" key={i}>
              {c}
            </UI.TableHead>
          ))}
        </UI.TableRow>
      </UI.TableHeader>
      <UI.TableBody>
        {!rows.length && (
          <UI.TableRow>
            <UI.TableCell colSpan={columns.length}>
              <EmptyState>{t('No data')}</EmptyState>
            </UI.TableCell>
          </UI.TableRow>
        )}
        {rows.map((row, i) => (
          <UI.TableRow key={i}>
            {row.map((v, j) => (
              <UI.TableCell key={j}>{v}</UI.TableCell>
            ))}
          </UI.TableRow>
        ))}
      </UI.TableBody>
    </UI.Table>
  )
}
export function Progress({ label, value }: { label: string; value?: number }) {
  return <UI.Progress aria-label={label} max={100} value={value} />
}
export function Breadcrumb({ items, label }: { items: Action[]; label: string }) {
  return (
    <UI.Breadcrumb aria-label={label}>
      <UI.BreadcrumbList>
        {items.map(({ title, run }, i) => (
          <React.Fragment key={i}>
            {i > 0 && <UI.BreadcrumbSeparator />}
            <UI.BreadcrumbItem>
              {i === items.length - 1 ? (
                <UI.BreadcrumbPage>{title}</UI.BreadcrumbPage>
              ) : (
                <UI.BreadcrumbLink asChild>
                  <button type="button" onClick={run}>
                    {title}
                  </button>
                </UI.BreadcrumbLink>
              )}
            </UI.BreadcrumbItem>
          </React.Fragment>
        ))}
      </UI.BreadcrumbList>
    </UI.Breadcrumb>
  )
}
export function StatusBar({ children }: React.PropsWithChildren) {
  return (
    <div role="status" className="flex w-full min-w-0 items-center gap-1.5 overflow-hidden text-xs text-[var(--muted)]">
      {children}
    </div>
  )
}
export function Sidebar({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <aside className="overflow-auto" aria-label={label}>
      {children}
    </aside>
  )
}
export function SplitPane({
  left,
  children,
  label,
}: {
  left: React.ReactNode
  label: string
  children: React.ReactNode
}) {
  const [width, resize] = useState(216)
  return (
    <div className="flex min-h-32">
      <div className="relative max-w-[76%] shrink-0" style={{ width }}>
        {left}
        <Splitter label={label} value={width} set={resize} min={120} />
      </div>
      <div className="min-w-0 p-3 break-all">{children}</div>
    </div>
  )
}
export function CommandPalette({
  open,
  onOpenChange,
  items,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  items: Action[]
}) {
  const t = useLabels()
  const [q, set] = useState('')
  const translate = useTranslation()
  const list = items.filter(
    (i) => !i.disabled && translate(i.title).toLocaleLowerCase().includes(q.toLocaleLowerCase()),
  )
  const close = (v: boolean) => {
    set('')
    onOpenChange(v)
  }
  function run(i: Action) {
    close(false)
    i.run()
  }
  return (
    <Modal title={t('Commands')} open={open} onOpenChange={close}>
      <UI.Command shouldFilter={false} label={t('Find command')}>
        <UI.CommandInput
          autoFocus
          aria-label={t('Find command')}
          placeholder={t('Find command')}
          value={q}
          onValueChange={set}
        />
        <UI.CommandList>
          <UI.CommandEmpty>
            <EmptyState compact>{t('No commands')}</EmptyState>
          </UI.CommandEmpty>
          {list.map((a) => (
            <UI.CommandItem key={a.title} value={a.title} onSelect={() => run(a)}>
              {translate(a.title)}
            </UI.CommandItem>
          ))}
        </UI.CommandList>
      </UI.Command>
    </Modal>
  )
}
