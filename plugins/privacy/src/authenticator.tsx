import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useState } from 'react'
import { InlineMessage, DialogActions, Button, Input, Modal, ErrorState, LoadingState } from '@studio/ui'
import { request } from './request'

export function Authenticator({ token, close }: { token: string; close: () => void }) {
  const [secret, seed] = useState('')
  const [codes, finish] = useState<string[]>([])
  const [error, show] = useState('')
  const [busy, wait] = useState(false)
  useEffect(() => {
    let active = true
    request('enroll', { token }).then(
      ({ key }) => {
        if (active) seed(key)
      },
      (err) => {
        if (active) show(err.message)
      },
    )
    return () => {
      active = false
    }
  }, [token])
  return (
    <Modal
      open
      title={codes.length ? "Paired" : "Pair authenticator"}
      onOpenChange={(v) => {
        if (!v && !busy) close()
      }}
    >
      {codes.length ? (
        <div className="grid gap-4 p-5 text-center">
          <InlineMessage as="p" kind="status">Authenticator paired. Save the one-time recovery codes offline.</InlineMessage>
          <pre className="select-text rounded-md bg-muted p-3 text-sm leading-6">
            {codes.join('\n')}
          </pre>
          <Button variant="default" onClick={close}>
            Done
          </Button>
        </div>
      ) : (
        <form
          className="grid gap-5 p-5 text-center"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!secret || busy) return
            const code = new FormData(e.currentTarget).get('code')
            wait(true)
            show('')
            try {
              const result = await request('confirm', { token, code })
              seed('')
              finish(result.codes)
            } catch (err) {
              show((err as Error).message)
            } finally {
              wait(false)
            }
          }}
        >
          {secret ? (
            <>
              <code className="select-text break-all text-sm">{secret}</code>
              <QRCodeSVG
                className="mx-auto max-w-full rounded-md"
                title={"Authenticator QR code"}
                size={200}
                marginSize={4}
                value={`otpauth://totp/Studio:Vault?secret=${secret}&issuer=Studio&digits=6&period=30`}
              />
              <Input
                className="text-center"
                required
                name="code"
                aria-label={"Authentication code"}
                placeholder={"Enter the six-digit code"}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                pattern="[0-9]{6}"
              />
              {error && (
                <InlineMessage as="p" kind="alert" className="text-sm text-destructive">
                  {error}
                </InlineMessage>
              )}
              <DialogActions submit confirm={"Confirm pairing"} busy={busy} onCancel={close} />
            </>
          ) : error ? (
            <ErrorState>{error}</ErrorState>
          ) : (
            <LoadingState>Generating authenticator key…</LoadingState>
          )}
        </form>
      )}
    </Modal>
  )
}
