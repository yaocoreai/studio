import { useEffect, useId, useRef, useState } from 'react'
import { GlyphSearch as Search } from './glyphs'
import { ActionTooltip, Button, Input, Modal } from './index'
import { shortcutLabel } from '@studio/sdk/react'

/** Render a portable keybinding using the platform's modifier labels. */
export function ShortcutBadge({ keys }: { keys: string }) {
  return keys ? (
    <kbd className="shrink-0 rounded border bg-muted px-2 py-1 text-xs text-muted-foreground">
      {shortcutLabel(keys)}
    </kbd>
  ) : null
}
/** Filter externally and supply stable IDs. Arrow keys and Enter keep focus on the query. */
export function QuickList({
  title,
  query,
  onQuery,
  items,
  onSelect,
  onClose,
  status,
  placeholder,
}: {
  title: string
  query: string
  onQuery: (q: string) => void
  items: { id: string; label: string; detail?: string; keys?: string }[]
  onSelect: (id: string) => void
  onClose: () => void
  status?: string
  placeholder: string
}) {
  const [index, set] = useState(0),
    list = useRef<HTMLDivElement>(null),
    id = useId()
  const current = Math.min(index, items.length - 1)
  useEffect(() => {
    list.current?.children[current]?.scrollIntoView({ block: 'nearest' })
  }, [current, query])
  return (
    <Modal
      title={title}
      open
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
    >
      <div className="quick-list grid min-w-0 gap-2 px-3 pb-3">
        <div className="relative mx-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            className="h-9 pl-9 focus-visible:ring-2 focus-visible:ring-ring/25"
            data-autofocus
            role="combobox"
            aria-label={title}
            aria-expanded
            aria-controls={id}
            aria-activedescendant={current >= 0 ? id + '-' + current : undefined}
            placeholder={placeholder}
            value={query}
            onChange={(e) => {
              set(0)
              onQuery(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || !items.length) return
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                set((current + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length)
              }
              if (e.key === 'Enter' && !e.repeat) {
                e.preventDefault()
                onSelect(items[current].id)
              }
            }}
          />
        </div>
        {status && (
          <small role="status" className="px-2 pt-1 text-xs font-medium text-muted-foreground">
            {status}
          </small>
        )}
        <div
          id={id}
          ref={list}
          role="listbox"
          aria-label={title}
          className="grid max-h-[min(45dvh,24rem)] min-w-0 gap-0.5 overflow-y-auto overscroll-contain"
        >
          {items.map((r, i) => (
            <Button
              variant="unstyled"
              role="option"
              tabIndex={-1}
              id={id + '-' + i}
              aria-selected={current === i}
              key={r.id}
              className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-2 text-left text-sm aria-selected:bg-accent"
              onPointerMove={(event) => {
                if (event.pointerType === 'mouse') set(i)
              }}
              onClick={() => onSelect(r.id)}
            >
              <span className="flex min-w-0 flex-1 items-baseline gap-2">
                <ActionTooltip label={r.label}>
                  <span className="truncate font-medium">{r.label}</span>
                </ActionTooltip>
                {r.detail && (
                  <ActionTooltip label={r.detail}>
                    <small className="max-w-[44%] shrink-0 truncate text-xs text-muted-foreground">
                      {r.detail}
                    </small>
                  </ActionTooltip>
                )}
              </span>
              {r.keys && <ShortcutBadge keys={r.keys} />}
            </Button>
          ))}
        </div>
      </div>
    </Modal>
  )
}
