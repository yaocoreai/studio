import { useEffect, useState } from 'react'
import { useStudio, useTranslation, useViewLifecycle } from '@studio/sdk'
import { Button, ConfirmDialog, InlineMessage, PreferenceRow } from '@studio/ui'

type Review = {
  id: string
  version: string
  digest: string
  binding: string
  source: string
  ticket?: string
  trusted: boolean
}

function ReviewDialog({ review, close }: { review: Review; close: () => void }) {
  const { api } = useStudio()
  const t = useTranslation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function decide(allow: boolean) {
    setBusy(true)
    try {
      if (allow || review.ticket)
        await api('nativeTrust', {
          action: allow ? (review.ticket ? 'approve' : 'restore') : 'decline',
          id: review.id, digest: review.digest, binding: review.binding, ticket: review.ticket,
        })
      close()
    } catch {
      if (!allow) close()
      else setError('Could not save trust. Check the extension and try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <ConfirmDialog title={t('Allow native code?')} confirm={t('Trust this version')}
      onCancel={() => decide(false)} onConfirm={() => decide(true)} busy={busy} error={error}>
      <strong className="block text-foreground">{review.id} · {review.version} · {review.source}</strong>
      <p className="my-3">{t('This code can access files, the network and processes as your OS user. Trust applies across folders until revoked or the code changes.')}</p>
      <code className="block break-all text-xs select-text">SHA-256 · {review.digest}</code>
    </ConfirmDialog>
  )
}

export function NativePrompt() {
  const { api, readonly, plugins } = useStudio()
  const [review, setReview] = useState<Review>()
  const enabled = !readonly && plugins.some(p => p.active && p.permissions?.includes('system.native.run'))
  useEffect(() => {
    if (!enabled) return
    let controller: AbortController | undefined
    let retry: number | undefined
    async function check(attempt = 0) {
      clearTimeout(retry)
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      try {
        const next = await api('nativeTrust', { action: 'pending' }, signal)
        if (!signal.aborted) setReview(old => old?.ticket === next?.ticket ? old : next ?? undefined)
      } catch {
        if (!signal.aborted) {
          setReview(undefined)
          if (attempt < 2) retry = window.setTimeout(() => check(attempt + 1), 1000 * (attempt + 1))
        }
      }
    }
    const refresh = () => void check()
    window.addEventListener('studio-native-review', refresh)
    return () => {
      window.removeEventListener('studio-native-review', refresh)
      controller?.abort()
      clearTimeout(retry)
    }
  }, [enabled])
  return enabled && review ? <ReviewDialog key={review.ticket} review={review} close={() => setReview(undefined)} /> : null
}

export function NativeSettings({ id }: { id: string }) {
  const { api } = useStudio()
  const t = useTranslation()
  const [review, setReview] = useState<Review>()
  const visible = useViewLifecycle()
  const [confirm, show] = useState(false)
  const [error, fail] = useState(false)
  useEffect(() => {
    if (!visible) return
    const controller = new AbortController()
    api('nativeTrust', { action: 'inspect', id }, controller.signal)
      .then(result => { if (!controller.signal.aborted) setReview(result) })
      .catch(() => { if (!controller.signal.aborted) fail(true) })
    return () => controller.abort()
  }, [id, confirm, visible])
  if (error) return <InlineMessage kind="alert">{t('Native access unavailable')}</InlineMessage>
  if (!review) return null
  return (
    <PreferenceRow label="Native execution">
      <Button variant="outline" onClick={async () => {
        if (!review.trusted) return show(true)
        try {
          setReview(await api('nativeTrust', { action: 'revoke', id, digest: review.digest, binding: review.binding }))
        } catch { fail(true) }
      }}>{t(review.trusted ? 'Revoke trust' : 'Trust this version')}</Button>
      {confirm && <ReviewDialog review={review} close={() => show(false)} />}
    </PreferenceRow>
  )
}
