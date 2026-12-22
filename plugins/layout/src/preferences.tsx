import { useRef, useState } from 'react'
import { BrandIcon, readBrandIcon, useBrandIcon, type BrandTheme } from './brand'
import { useStudio, useTranslation } from '@studio/sdk'
import { PreferenceGroup, Button, Input, OrderSettings } from '@studio/ui'

function IconSetting({ theme }: { theme: BrandTheme }) {
  const t = useTranslation()
  const { src, setIcon } = useBrandIcon(theme)
  const label = t(theme === 'dark' ? "Dark theme icon" : "Light theme icon")
  const picker = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [invalid, setInvalid] = useState(false)
  async function upload(file: File) {
    setBusy(true)
    setInvalid(false)
    try {
      setIcon(await readBrandIcon(file))
    } catch {
      setInvalid(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="setting flex-wrap gap-3" role="group" aria-label={label}>
        <span>{label}</span>
        <div className="flex items-center gap-3">
          <span
            className={`grid size-11 shrink-0 place-items-center rounded-md border ${theme === 'dark' ? 'bg-zinc-950 text-white' : 'bg-white text-zinc-950'}`}
          >
            <BrandIcon theme={theme} />
          </span>
          <Input
            ref={picker}
            type="file"
            className="hidden"
            aria-label={label}
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void upload(file)
            }}
          />
          <Button variant="outline" disabled={busy} onClick={() => picker.current?.click()}>
            Upload icon
          </Button>
          {src && (
            <Button
              disabled={busy}
              onClick={() => {
                setInvalid(false)
                setIcon('')
              }}
            >
              Restore default icon
            </Button>
          )}
        </div>
      </div>
      {invalid && <small role="alert">Choose a PNG, JPG, WebP or SVG image up to 2 MB.</small>}
    </>
  )
}

export default function Preferences() {
  const { config, configure, registry } = useStudio()
  const t = useTranslation()
  return (
    <div>
      <PreferenceGroup title={"Branding"}>
        <IconSetting theme="light" />
        <IconSetting theme="dark" />
        <label className="setting">
          Brand name
          <Input
            className="max-w-60"
            maxLength={32}
            placeholder={t("Studio")}
            value={config.brandName || ''}
            onChange={(e) => configure('brandName', e.target.value)}
          />
        </label>
      </PreferenceGroup>
      <PreferenceGroup title={"Navigation"}>
        <OrderSettings
          configKey="navigation"
          items={registry
            .get('layout.navigation')
            .filter((r) => r.id !== 'ui-explorer' || config.showComponents)}
          showReset={false}
          keepOne
        />
      </PreferenceGroup>
    </div>
  )
}
