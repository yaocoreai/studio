import { useRef, useState } from 'react'
import { useStudio } from '@studio/sdk'
import {
  InlineMessage,
  PreferenceGroup, PreferenceRow,
  OrderSettings,
  PreferenceSwitch,
  Input,
  Button,
  SelectField,
  useLabels,
} from '@studio/ui'

function Illustration({ field, label }: { field: string; label: string }) {
  const { config, configure } = useStudio()
  const t = useLabels()
  const picker = useRef<HTMLInputElement>(null)
  const [error, fail] = useState(false)
  const [busy, wait] = useState(false)
  async function upload(file: File) {
    wait(true)
    fail(false)
    try {
      if (
        file.size > 5 * 1024 * 1024 ||
        !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
      )
        throw Error()
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const ratio = Math.min(720 / bitmap.width, 360 / bitmap.height, 1)
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
      try {
        canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      } finally {
        bitmap.close()
      }
      const data = canvas.toDataURL('image/webp', 0.82)
      if (!data.startsWith('data:image/webp;') || data.length > 400000) throw Error()
      await configure(field, data)
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="setting flex-wrap">
        <span>{label}</span>
        <div className="flex items-center gap-2">
          <Input
            type="file"
            className="hidden"
            ref={picker}
            aria-label={label}
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void upload(f)
            }}
          />
          {config[field]?.startsWith('data:image/webp;') && (
            <>
              <img className="h-9 w-16 object-contain" alt="" src={config[field]} />
              <Button disabled={busy} variant="ghost" onClick={() => configure(field, '')}>
                {t('Remove')}
              </Button>
            </>
          )}
          <Button disabled={busy} variant="outline" onClick={() => picker.current?.click()}>
            {t('Upload image')}
          </Button>
        </div>
      </div>
      {error && (
        <InlineMessage as="small" kind="alert">
          {t('Use PNG, JPEG or WebP up to 5 MB')}
        </InlineMessage>
      )}
    </>
  )
}

export default function Preferences() {
  const { registry, config, configure } = useStudio()
  const t = useLabels()
  const layout = config.widgets || {}
  const hidden: string[] = Array.isArray(layout.hidden) ? layout.hidden : []
  const visible = !hidden.includes('greeting')
  function input(key: string, label: string, placeholder = '', limit = 100) {
    return (
      <PreferenceRow label={label} htmlFor={key}>
        <Input
          id={key} className="max-w-60"
          placeholder={placeholder}
          maxLength={limit}
          value={config[key] || ''}
          onChange={(e) => configure(key, e.target.value)}
        />
      </PreferenceRow>
    )
  }
  function select(key: string, label: string, choices: Record<string, string>) {
    return (
      <PreferenceRow label={label}>
        <SelectField
          className="w-40"
          label={label}
          items={Object.entries(choices).map(([value, label]) => ({ value, label }))}
          value={config[key] || Object.keys(choices)[0]}
          onValueChange={(v) => configure(key, v)}
        />
      </PreferenceRow>
    )
  }
  const custom = t('Custom')
  const birthday = config.greetingBirthday
  return (
    <>
      <PreferenceGroup title={"Greeting card"}>
        <PreferenceSwitch
          label={t('Show greeting card')}
          value={visible}
          onChange={(v) =>
            configure('widgets', {
              ...layout,
              hidden: v ? hidden.filter((id) => id !== 'greeting') : [...hidden, 'greeting'],
            })
          }
        />
        {visible && (
          <>
            {input('greetingName', t('My name'), t('Optional'), 32)}
            {input('greetingBirthday', t('Birthday (MM-DD)'), 'MM-DD', 5)}
            {birthday &&
              (!/^\d\d-\d\d$/.test(birthday) ||
                new Date('2000-' + birthday + 'T12:00:00').toLocaleDateString('sv-SE').slice(-5) !==
                  birthday) && (
                <InlineMessage as="small" kind="alert">
                  {t('Enter a valid date such as 02-29')}
                </InlineMessage>
              )}
            {select('greetingMode', t('Greeting'), {
              auto: t('Automatic'),
              custom,
            })}
            {config.greetingMode === 'custom' &&
              input('greetingTitle', t('Custom greeting'), '{greeting} {name}')}
            {select('greetingLineMode', t('Daily message'), {
              auto: t('Daily rotation'),
              custom,
            })}
            {config.greetingLineMode === 'custom' &&
              input('greetingLine', t('Custom message'))}
            {(config.greetingMode === 'custom' || config.greetingLineMode === 'custom') && (
              <p className="py-2 text-xs opacity-75">
                {t('Variables')} {'{name} · {date} · {weekday} · {greeting}'}
              </p>
            )}
          </>
        )}
      </PreferenceGroup>
      {visible && (
        <PreferenceGroup title="Illustration">
          {select('greetingBackground', t('Card background'), {
            auto: t('Match theme'),
            sage: t('Sage'),
            plain: t('Plain'),
          })}
          {select('greetingArt', t('Illustration'), {
            auto: t('Time of day'),
            morning: t('Morning'),
            day: t('Day'),
            evening: t('Sunset'),
            night: t('Night'),
          })}
          <Illustration field="greetingLight" label={t('Light illustration')} />
          <Illustration field="greetingDark" label={t('Dark illustration')} />
          <small>
            {t(
              'Uploaded images override the built-in illustration until removed.',
            )}
          </small>
        </PreferenceGroup>
      )}
      <PreferenceGroup title={"Dashboard cards"}>
        <OrderSettings
          configKey="widgets"
          showReset={false}
          items={registry.get('dashboard.widgets').filter((row) => row.view)}
        />
      </PreferenceGroup>
    </>
  )
}
