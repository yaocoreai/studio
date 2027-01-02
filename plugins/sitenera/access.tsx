import { Advanced } from './advanced'
import { useEffect, useRef, useState } from 'react'
import { useExtensionServices, useResources, useStudio, copyText } from '@studio/sdk/react'
import { Button, InlineMessage } from '@studio/ui'
import { serviceBase, type Connection } from './remote'
import translations from './languages/access.json'

type Access = { uri: string; session: string; mode: 'read' | 'write' }
type Props = {
  project: string
  delivery: string
  allowMedia?: () => Promise<void>
  config?: Connection
  revision: string
  locale?: string
  disabled: boolean
  target?: string
  remoteTheme?: string
  sourcePath?: string
}
export function ContentAccess({
  delivery,
  project,
  allowMedia,
  config,
  revision,
  locale,
  disabled,
  target,
  remoteTheme,
  sourcePath,
}: Props) {
  const api = useExtensionServices()
  const resources = useResources()
  const studio = useStudio()
  const lang = studio.config.language?.split('-')[0] as keyof typeof translations
  const t = translations[lang] ?? translations.en
  const [access, set] = useState<Access>()
  const [message, report] = useState('')
  const [busy, wait] = useState(false)
  const current = useRef<Access | undefined>(undefined)
  const mounted = useRef(true)
  const generation = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const close = async () => {
    const active = current.current
    if (!active) return
    const revoke = api.call('sitenera.share', { ...active, mode: 'off' })
    if (current.current !== active) return
    window.clearTimeout(timer.current)
    current.current = undefined
    if (mounted.current) {
      set(undefined)
      report('')
    }
    await revoke
  }
  useEffect(() => {
    mounted.current = true
    const hide = () => {
      generation.current++
      void close().catch(() => {})
    }
    window.addEventListener('pagehide', hide)
    return () => {
      window.removeEventListener('pagehide', hide)
      generation.current++
      mounted.current = false
      window.clearTimeout(timer.current)
      void close().catch(() => {})
    }
  }, [])
  useEffect(() => {
    if (disabled) generation.current++
    if (disabled) void close().catch(() => report(t.failed))
  }, [disabled])
  useEffect(() => {
    if (!access) return
    const interval = window.setInterval(() => {
      if (current.current !== access) return
      void api.call('sitenera.share', { ...access, mode: 'pulse' }).catch(() => {
        if (current.current === access) {
          void close().catch(() => {})
          report(t.failed)
        }
      })
    }, 2000)
    return () => window.clearInterval(interval)
  }, [access])
  async function open(mode: Access['mode']) {
    const version = generation.current
    wait(true)
    report('')
    try {
      const { items } = await resources.list({ project })
      const first = items[0]?.uri
      if (!first?.startsWith('studio://sitenera/') || !mounted.current) throw Error()
      const uri = first.slice(0, first.lastIndexOf('/'))
      const next = { uri, session: crypto.randomUUID(), mode }
      await api.call('sitenera.share', {
        ...next,
        delivery,
        revision,
        ...(config
          ? { base: serviceBase(config), siteId: config.siteId, locale }
          : {
              mode: mode === 'write' ? 'preview-write' : 'preview',
              siteId: 'local',
              locale: 'local',
            }),
      })
      current.current = next
      if (!mounted.current || generation.current !== version) return await close()
      set(next)
      timer.current = window.setTimeout(() => void close().catch(() => report(t.failed)), 600000)
    } catch {
      report(t.failed)
    } finally {
      wait(false)
    }
  }
  const selection = access && access.uri + '/selection.json'
  const uri = config && access ? access.uri + '/content' + (target || '') : selection
  const directory = remoteTheme ? '/remote-themes/' + remoteTheme : '/themes'
  const workflow =
    access &&
    config &&
    [
      access.uri + directory + (remoteTheme && sourcePath ? '/' + sourcePath : ''),
      'studio extension skill sitenera',
      access.uri + '/resources',
      'studio-sitenera review ' +
        "'" +
        access.uri.replaceAll("'", "'\\''") +
        "' " +
        (remoteTheme && /^[a-z0-9-]+$/.test(remoteTheme)
          ? remoteTheme + ' --source remote-themes'
          : '"$THEME"') +
        ' --webunit "$WEBUNIT" --service ' +
        new URL(config.url).origin,
    ].join('\n')
  return (
    <Advanced visible={!!access || !config}>
      <div className="grid gap-2">
        <p>
          {config && (
            <>
              {t.scope} · {config.siteId} · {locale}{' '}
            </>
          )}
          {t.selectionScope} {!config && t.selectedScope}
        </p>
        <div className="flex flex-wrap gap-2">
          {!access ? (
            <>
              <Button variant="outline" wrap disabled={disabled || busy} onClick={() => void open('read')}>
                {t.read}
              </Button>
              <Button variant="outline" wrap disabled={disabled || busy} onClick={() => void open('write')}>
                {config ? t.write : t.selectedWrite}
              </Button>
            </>
          ) : (
            <>
              <span>{access.mode === 'write' ? (config ? t.write : t.selectedWrite) : t.read}</span>
              {access.mode === 'write' && allowMedia && (
                <Button
                  variant="outline" wrap
                  disabled={busy || disabled}
                  onClick={async () => {
                    wait(true)
                    try {
                      await allowMedia()
                      report(t.enabled)
                    } catch {
                      report(t.failed)
                    } finally {
                      wait(false)
                    }
                  }}
                >
                  {t.media}
                </Button>
              )}
              <Button variant="outline" wrap onClick={() => void close().catch(() => report(t.failed))}>{t.stop}</Button>
              {config && (
                <Button
                  onClick={() =>
                    void copyText(
                      uri! + String.fromCharCode(10) + 'studio extension skill sitenera',
                    ).then(
                      () => studio.notice(t.copied, 'success'),
                      () => studio.notice(t.failed, 'error'),
                    )
                  }
                >
                  {t.copy}
                </Button>
              )}
              {config && (
                <Button
                  variant="outline" wrap
                  onClick={() =>
                    void copyText(workflow!).then(
                      () => studio.notice(t.copied, 'success'),
                      () => studio.notice(t.failed, 'error'),
                    )
                  }
                >
                  {t.workflow}
                </Button>
              )}
              <Button
                variant="outline" wrap
                onClick={() =>
                  void copyText(selection!).then(
                    () => studio.notice(t.copied, 'success'),
                    () => studio.notice(t.failed, 'error'),
                  )
                }
              >
                {t.selection}
              </Button>
            </>
          )}
        </div>
        {uri && <code className="break-all">{uri}</code>}
        {message && <InlineMessage kind="status">{message}</InlineMessage>}
      </div>
    </Advanced>
  )
}
