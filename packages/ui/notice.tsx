import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react'
import { Toast } from 'radix-ui'
import { useCallback, useRef, useState } from 'react'
import type { NoticeTone } from '@studio/sdk'
import { useStudio, useTranslation } from '@studio/sdk'

const tones = {
  info: [Info, 'text-muted-foreground'],
  success: [CircleCheck, 'text-foreground'],
  warning: [TriangleAlert, 'text-foreground'],
  error: [CircleAlert, 'text-destructive'],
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
    set((prev) => ({
      id: prev.id + 1,
      message,
      tone: typeof tone === 'string' && Object.hasOwn(tones, tone) ? tone : 'info',
    }))
  }, [])
  return { current, notice }
}

export function NoticeHost({ current }: Pick<ReturnType<typeof useNotice>, 'current'>) {
  const t = useTranslation()
  const [Icon, color] = tones[current.tone]
  return (
    <Toast.Provider duration={3500} label={t("Notification")}>
      {current.message && (
        <Toast.Root
          key={current.id}
          data-tone={current.tone}
          duration={current.tone === 'error' ? 6500 : 3500}
          type={current.tone === 'error' ? 'foreground' : 'background'}
          className="toast pointer-events-auto flex items-center gap-2 text-sm"
        >
          <Icon className={'size-4 shrink-0 ' + color} aria-hidden="true" />
          <Toast.Description className="min-w-0 max-h-[35dvh] overflow-auto wrap-anywhere">
            {t(current.message)}
          </Toast.Description>
          <Toast.Close
            aria-label={t("Dismiss notification")}
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </Toast.Close>
        </Toast.Root>
      )}
      <Toast.Viewport className="pointer-events-none fixed top-4 left-1/2 z-[2000] w-max max-w-[90vw] -translate-x-1/2" />
    </Toast.Provider>
  )
}
