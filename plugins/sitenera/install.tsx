import { InlineMessage } from '@studio/ui'
import { useRef, useState } from 'react'
import { useStudio } from '@studio/sdk/react'
import { Button, Input } from '@studio/ui'
import labels from './languages/install.json'

export function useInstallLabels() {
  const studio = useStudio()
  return labels[studio.config.language?.split('-')[0] as keyof typeof labels] ?? labels.en
}

export function WebsiteForm({
  host,
  name,
  locked,
  submit,
}: {
  host: string
  name: string
  locked: boolean
  submit: (envelope?: string) => Promise<{ key?: string; error?: string }>
}) {
  const t = useInstallLabels()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const running = useRef(false)
  const fields = {
    siteName: name,
    defaultLocale: 'en',
    defaultCurrency: 'USD',
    account: '',
    name: '',
    email: '',
    password: '',
  }
  return (
    <form
      className="grid gap-2 rounded border p-3"
      autoComplete="off"
      onSubmit={async (event) => {
        event.preventDefault()
        if (locked || running.current) return
        const form = event.currentTarget
        const data = Object.fromEntries(new FormData(form))
        const password = String(data.password)
        if (!/[a-z]/i.test(password) || !/[0-9]/.test(password)) {
          fail(t.rule)
          return
        }
        running.current = true
        wait(true)
        fail('')
        try {
          const { key } = await submit()
          if (!key) throw Error()
          const recipient = await crypto.subtle.importKey(
            'spki',
            Uint8Array.from(atob(key), (c) => c.charCodeAt(0)),
            { name: 'RSA-OAEP', hash: 'SHA-256' },
            false,
            ['wrapKey'],
          )
          const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
            'encrypt',
          ])
          const wrapped = await crypto.subtle.wrapKey('raw', aes, recipient, 'RSA-OAEP')
          const iv = crypto.getRandomValues(new Uint8Array(12))
          const encrypted = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv },
            aes,
            new TextEncoder().encode(JSON.stringify(data)),
          )
          const envelope = btoa(
            String.fromCharCode(...new Uint8Array(wrapped), ...iv, ...new Uint8Array(encrypted)),
          )
          if (!form.isConnected) return
          const result = await submit(envelope)
          if (result.error) throw Error()
        } catch {
          fail(t.failed)
        } finally {
          const input = form.elements.namedItem('password') as HTMLInputElement | null
          if (input) input.value = ''
          running.current = false
          wait(false)
        }
      }}
    >
      <strong className="break-all">
        {t.install} · {host}
      </strong>
      {Object.entries(fields).map(([key, value]) => (
        <label key={key}>
          {t[key as keyof typeof fields]}
          <Input
            name={key}
            defaultValue={value}
            required={key !== 'email'}
            disabled={locked || busy}
            type={key === 'password' ? 'password' : key === 'email' ? 'email' : 'text'}
            autoComplete={key === 'password' ? 'new-password' : 'off'}
            minLength={key === 'password' ? 8 : 1}
            maxLength={
              (
                {
                  account: 64,
                  name: 128,
                  email: 320,
                  password: 256,
                  defaultLocale: 35,
                  defaultCurrency: 3,
                } as Record<string, number>
              )[key] ?? 500
            }
          />
        </label>
      ))}
      <p>{t.rule}</p>
      <Button variant="primary" wrap type="submit" disabled={locked || busy}>
        {busy ? t.running : t.install}
      </Button>
      {error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
    </form>
  )
}
