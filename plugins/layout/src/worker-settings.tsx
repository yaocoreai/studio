import { useEffect, useState } from 'react'
import { useStudio, useTranslation, useViewLifecycle } from '@studio/sdk/react'
import { Button, ConfirmDialog, InlineMessage, PreferenceRow } from '@studio/ui'

type Review = {
  id: string
  version: string
  digest: string
  binding: string
  source: string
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
      if (allow)
        await api('workerTrust', { action: 'restore', id: review.id, binding: review.binding })
      close()
    } catch {
      if (!allow) close()
      else setError('Could not save trust. Check the extension and try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <ConfirmDialog
      title={t('Allow this worker to run?')}
      confirm={t('Trust this version')}
      onCancel={() => decide(false)}
      onConfirm={() => decide(true)}
      busy={busy}
      error={error}
    >
      <strong className="block text-foreground">
        {review.id} · {review.version} · {review.source}
      </strong>
      <p className="my-3">
        {t('This worker can access files, the network and processes as your OS user.')}
      </p>
      <code className="block break-all text-xs select-text">SHA-256 · {review.digest}</code>
    </ConfirmDialog>
  )
}

export function WorkerSettings({ id }: { id: string }) {
  const { api } = useStudio()
  const t = useTranslation()
  const [review, setReview] = useState<Review>()
  const visible = useViewLifecycle()
  const [confirm, show] = useState(false)
  const [error, fail] = useState(false)
  useEffect(() => {
    if (!visible) return
    const controller = new AbortController()
    api('workerTrust', { action: 'inspect', id }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setReview(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
    return () => controller.abort()
  }, [id, confirm, visible])
  if (error) return <InlineMessage kind="alert">{t('Worker unavailable')}</InlineMessage>
  if (!review) return null
  return (
    <PreferenceRow label="Execution permissions">
      <Button
        variant="outline"
        onClick={async () => {
          if (!review.trusted) return show(true)
          try {
            setReview(
              await api('workerTrust', {
                action: 'revoke',
                id,
                digest: review.digest,
                binding: review.binding,
              }),
            )
          } catch {
            fail(true)
          }
        }}
      >
        {t(review.trusted ? 'Revoke trust' : 'Trust this version')}
      </Button>
      {confirm && <ReviewDialog review={review} close={() => show(false)} />}
    </PreferenceRow>
  )
}
