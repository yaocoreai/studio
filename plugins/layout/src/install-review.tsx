import { useEffect, useRef, useState } from 'react'
import { requestProvider, useStudio, useTranslation } from '@studio/sdk/react'
import { DialogForm, Input, InlineMessage } from '@studio/ui'

type Review = {
  ticket: string
  expires: number
  id: string
  stage: 'build' | 'install' | 'authorization' | 'trust'
  action?: 'dev' | 'deploy'
  details: string
  label?: string
  repeat?: string
  worker?: boolean
}

async function request(
  view: string,
  action: string,
  ticket?: string,
  value?: string,
  repeat?: string,
) {
  const response = await requestProvider('/install-review', {
    body: JSON.stringify({ view, action, ticket, value, repeat }),
    keepalive: action === 'cancel',
    cache: 'no-store',
  })
  return (await response.json()).value
}

export function InstallPrompt() {
  const { readonly, notice } = useStudio()
  const t = useTranslation()
  const [view] = useState(() => crypto.randomUUID())
  const [review, setReview] = useState<Review>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const first = useRef<HTMLInputElement>(null)
  const second = useRef<HTMLInputElement>(null)
  const current = useRef<Review | undefined>(undefined)
  const pending = useRef(false)
  const live = useRef(false)

  function show(next?: Review) {
    if (!live.current) return
    current.current = next
    setReview(next)
    setError('')
  }
  useEffect(() => {
    if (readonly || window.parent !== window.top) return
    live.current = true
    async function inspect() {
      if (document.hidden || pending.current || current.current) return
      pending.current = true
      try {
        const next = await request(view, 'pending')
        if (next && live.current) show(next)
        else if (next) void request(view, 'cancel', next.ticket).catch(() => {})
      } catch {
        // A concurrent window may already own this prompt.
      } finally {
        pending.current = false
      }
    }
    function cancel() {
      const row = current.current
      if (row) void request(view, 'cancel', row.ticket).catch(() => {})
      show()
    }
    window.addEventListener('studio-install-review', inspect)
    window.addEventListener('pagehide', cancel)
    return () => {
      live.current = false
      window.removeEventListener('studio-install-review', inspect)
      window.removeEventListener('pagehide', cancel)
      cancel()
    }
  }, [readonly, view])
  useEffect(() => {
    if (!review) return
    first.current?.focus()
    const timer = setTimeout(() => show(), Math.max(0, review.expires - Date.now()))
    return () => clearTimeout(timer)
  }, [review])
  if (!review) return null
  const build = review.stage === 'build'
  const configuring=review.stage==='authorization'
  async function decide(approve: boolean) {
    if (!review || busy) return
    if (
      approve &&
      (document.hidden || !document.hasFocus() || navigator.userActivation?.isActive === false)
    )
      return
    if (
      approve &&
      review.repeat &&
      first.current?.value !== second.current?.value
    ) {
      setError(t('Passwords do not match'))
      return
    }
    setBusy(true)
    try {
      const result = request(
        view,
        approve ? 'confirm' : 'cancel',
        review.ticket,
        approve ? first.current?.value : undefined,
        approve ? second.current?.value : undefined,
      )
      if (first.current) first.current.value = ''
      if (second.current) second.current.value = ''
      const next = await result
      if (next?.failed) throw Error()
      show(approve ? (next ?? undefined) : undefined)
    } catch {
      show()
      if (approve && live.current)
        notice(t('Project review failed. Check the request and try again.'), 'error')
    } finally {
      if (live.current) setBusy(false)
    }
  }
  return (
    <DialogForm
      key={review.ticket}
      title={t(review.stage==='trust'?'Authorization':configuring?'Change authentication method':build ? 'Review project build' : 'Install plugin') + ' · ' + review.id}
      confirm={configuring||review.stage==='trust'?'Continue':build ? 'Trust and build' : 'Install and authorize'}
      busy={busy}
      error={error}
      onCancel={() => void decide(false)}
      onSubmit={() => decide(true)}
    >
      {build && (
        <InlineMessage kind="status">
          {t(
            'Build dependencies can run code with your OS permissions. Only build sources you trust.',
          )}
        </InlineMessage>
      )}
      {review.worker && (
        <InlineMessage kind="alert">
          {t(
            'This worker can access files, the network and processes as your OS user.',
          )}
        </InlineMessage>
      )}
      <pre
        className="max-h-[34vh] overflow-auto whitespace-pre-wrap break-all text-xs select-text"
        tabIndex={0}
      >
        {review.details}
      </pre>
      {review.label && (
        <label className="grid gap-2">
          {t(review.label)}
          <Input ref={first} type="password" autoComplete="off" required maxLength={4096} />
        </label>
      )}
      {review.repeat && (
        <label className="grid gap-2">
          {t(review.repeat)}
          <Input ref={second} type="password" autoComplete="off" required maxLength={4096} />
        </label>
      )}
    </DialogForm>
  )
}
