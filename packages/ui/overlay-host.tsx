import { useEffect, useRef, useState } from 'react'
import { Popover } from 'radix-ui'
import { NoticeHost, useNotice } from './notice'
import { getEmbedRuntime, useStudio, useTranslation } from '@studio/sdk/react'
import type { OverlayCall } from '../sdk/overlay'
import { layerRef } from './layers'
import { Button } from './index'
import { ConfirmDialog } from './dialog-actions'

type Entry = OverlayCall & { id: number; finish: (value?: number) => void }
let sequence = 0

/** Mount once in a layout. Only structured text and indexed choices cross frames. */
export function OverlayHost() {
  const [entries, set] = useState<Entry[]>([])
  const studio = useStudio()
  const local = useNotice()
  const notice = studio?.notice ?? local.notice
  const notify = useRef(notice)
  notify.current = notice
  useEffect(() => {
    const active = new Set<Entry>()
    function receive(event: Event) {
      if (event.defaultPrevented || getEmbedRuntime()?.state.available) return
      // An embedded decision must never fall back to local consent during negotiation or revocation.
      if (!studio && parent !== window && (event as CustomEvent<OverlayCall>).detail.request.kind === 'confirm') return
      event.preventDefault()
      const { request, source, port } = (event as CustomEvent<OverlayCall>).detail
      if (active.size >= 8) {
        port.postMessage({ error: 'VIEW_BUSY' })
        port.close()
        return
      }
      port.postMessage({ ready: true, box: request.kind === 'anchor' ? request.box : undefined })
      if (request.kind === 'notice') {
        notify.current(source ? source + ' · ' + request.text : request.text, 'info')
        port.postMessage({ value: null })
        port.close()
        return
      }
      const entry: Entry = {
        id: ++sequence,
        request,
        source,
        port,
        finish(value) {
          if (!active.delete(entry)) return
          port.postMessage({ value })
          port.close()
          set((old) => old.filter((x) => x.id !== entry.id))
        },
      }
      active.add(entry)
      port.onmessage = ({ data }) => {
        if (data?.close) return entry.finish()
        if (request.kind === 'anchor') {
          port.postMessage({ ready: true, box: data.box })
          return
        }
        if (data?.box && request.box)
          set((old) =>
            old.map((x) =>
              x.id === entry.id ? { ...x, request: { ...request, box: data.box } } : x,
            ),
          )
      }
      if (request.kind !== 'anchor') set((old) => [...old, entry])
    }
    window.addEventListener('studio-overlay-request', receive)
    return () => {
      window.removeEventListener('studio-overlay-request', receive)
      for (const item of active) item.finish()
    }
  }, [])
  // Passive hints do not hold the queue. Independent modal requests wait
  // for the active decision while nested forms keep their own component tree.
  const first = entries.find((entry) => entry.request.kind !== 'hint')
  return (
    <>
      {!studio && <NoticeHost current={local.current} />}
      {entries
        .filter((entry) => entry === first || entry.request.kind === 'hint')
        .map((entry) => (
          <Surface key={entry.id} {...entry} />
        ))}
    </>
  )
}
function Surface({ request, source, finish }: Entry) {
  const t = useTranslation()
  const hint = request.kind === 'hint'
  const box = request.box
  const before = useRef(document.activeElement)
  if (!box)
    return (
      <ConfirmDialog
        title={[source, t('Confirm')].filter(Boolean).join(' · ')}
        confirm={t('Confirm')}
        onCancel={() => finish()}
        onConfirm={() => finish(1)}
      >
        {request.text}
      </ConfirmDialog>
    )
  const rect = new DOMRect(box.x, box.y, box.width, box.height)
  return (
    <Popover.Root
      open
      modal={!hint}
      onOpenChange={(open) => {
        if (!open) finish()
      }}
    >
      <Popover.Anchor virtualRef={{ current: { getBoundingClientRect: () => rect } }} />
      <Popover.Portal>
        <Popover.Content
          ref={hint ? undefined : layerRef}
          sideOffset={6}
          collisionPadding={8}
          align="start"
          aria-label={request.text}
          role={hint ? 'tooltip' : 'dialog'}
          className="z-[1500] grid max-w-[90vw] gap-1 rounded-md border bg-popover p-2 text-sm text-popover-foreground shadow-md wrap-anywhere"
          style={{
            maxHeight: 'var(--radix-popover-content-available-height)',
            overflowY: 'auto',
            pointerEvents: hint ? 'none' : 'auto',
          }}
          onOpenAutoFocus={(e) => {
            if (hint) e.preventDefault()
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            if (!hint && before.current instanceof HTMLElement && before.current.isConnected)
              before.current.focus()
          }}
          onKeyDown={(e) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
            const buttons = Array.from(e.currentTarget.querySelectorAll('button'))
            if (!buttons.length) return
            e.preventDefault()
            const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
            buttons[
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? buttons.length - 1
                  : (i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
            ].focus()
          }}
        >
          <div className="text-muted-foreground">
            {[source, request.text].filter(Boolean).join(' · ')}
          </div>
          {request.items?.map((item, i) => (
            <Button key={i} variant="ghost" className="justify-start" onClick={() => finish(i)}>
              {item}
            </Button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
