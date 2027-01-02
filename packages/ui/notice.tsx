import { GlyphCircleAlert as CircleAlert, GlyphCircleCheck as CircleCheck, GlyphInfo as Info, GlyphTriangleAlert as TriangleAlert, GlyphX as X } from './glyphs'
import { Toast } from 'radix-ui'
import { useCallback, useRef, useState } from 'react'
import type { NoticeTone } from '@studio/sdk/react'
import { getEmbedRuntime, useStudio, useTranslation } from '@studio/sdk/react'

const tones = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleAlert,
} as const

export function useSaveNotice() {
  const { notice } = useStudio()
  const lastSuccess = useRef(-Infinity)
  return {
    saved(message: string, automatic = false) {
      const now = performance.now()
      if (automatic && now - lastSuccess.current < 4000) return
      lastSuccess.current = now
      notice(message, 'success', automatic)
    },
    failed(message: string) {
      lastSuccess.current = -Infinity
      notice(message, 'error')
    },
  }
}

export function useNotice() {
  const [current, set] = useState<{ id: number; message: string; tone: NoticeTone }>({
    id: 0,
    message: '',
    tone: 'info',
  })
  const foregroundUntil = useRef(0)
  const notice = useCallback((message: string, tone: NoticeTone = 'info', automatic = false) => {
    if (typeof message !== 'string' || !message.trim()) return
    // Background saves must not immediately replace a user action or an error.
    const now = performance.now()
    if (automatic && now < foregroundUntil.current) return
    if (!automatic) foregroundUntil.current = now + (tone === 'error' ? 3500 : 1500)
    const runtime = getEmbedRuntime()
    if (runtime?.state.capabilities.includes('notice')) {
      void runtime.ui.notice(message).catch(() => {})
      return
    }
    set((prev) => ({
      id: prev.id + 1,
      message,
      tone: typeof tone === 'string' && Object.hasOwn(tones, tone) ? tone : 'info',
    }))
  }, [])
  return { current, notice }
}

const placements = {
  'top-center': 'top-4 left-1/2 -translate-x-1/2',
  'top-right': 'top-4 right-4',
  'bottom-right': 'bottom-4 right-4',
} as const

export type NoticePosition = keyof typeof placements

/** Mount once in the layout. Repeated visible messages keep their timer and focus. */
export function NoticeHost({
  current,
  position = 'top-center',
}: Pick<ReturnType<typeof useNotice>, 'current'> & { position?: NoticePosition }) {
  const [dismissed, dismiss] = useState<number>()
  const placement = Object.hasOwn(placements, position) ? position : 'top-center'
  const t = useTranslation()
  const message = t(current.message)
  const Icon = tones[current.tone]
  // After manual dismissal the focused viewport can keep Radix's pause flag set.
  // Start a fresh timer context for the next message, never for a visible duplicate.
  return (
    <Toast.Provider key={dismissed} duration={3500} label={t("Notification")}>
      {message && current.id !== dismissed && (
        <Toast.Root
          key={JSON.stringify([current.tone, message])}
          onOpenChange={(open) => { if (!open) dismiss(current.id) }}
          data-tone={current.tone}
          duration={current.tone === 'error' ? 6500 : 3500}
          type={current.tone === 'error' ? 'foreground' : 'background'}
          className="toast ui-status pointer-events-auto flex items-center gap-2 text-sm"
        >
          <Icon className="size-4 shrink-0" aria-hidden="true" />
          <Toast.Description className="min-w-0 max-h-[35dvh] overflow-auto wrap-anywhere">
            {message}
          </Toast.Description>
          <Toast.Close
            aria-label={t("Dismiss notification")}
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </Toast.Close>
        </Toast.Root>
      )}
      <Toast.Viewport
        data-toast-viewport=""
        data-position={placement}
        className={'pointer-events-none fixed z-[2000] w-max max-w-[90vw] ' + placements[placement]}
      />
    </Toast.Provider>
  )
}
