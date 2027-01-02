import { useState } from 'react'
import { Button, Disclosure, PreferenceGroup, PreferenceRow, PreferenceSwitch, useLabels } from '@studio/ui'

export default function SettingsExample() {
  const t = useLabels()
  const [wrap, setWrap] = useState(true)
  return (
    <div className="w-full min-w-0">
      <PreferenceGroup title={t('Editor')} description={t('Changes affect only this preview.')}>
        <PreferenceSwitch label={t('Wrap lines')} value={wrap} onChange={setWrap} />
        <PreferenceRow label={t('Preview')} description={t('Restore the default line wrapping.')}>
          <Button variant="outline" disabled={wrap} onClick={() => setWrap(true)}>
            {t('Reset')}
          </Button>
        </PreferenceRow>
        <Disclosure title={t('Sample')} defaultOpen>
          <div className={wrap ? 'wrap-anywhere' : 'overflow-x-auto whitespace-nowrap'}>
            {t('Open a file or project to see it here.')} — Atlas / Birch / Cedar / Delta / Echo / Fern
          </div>
        </Disclosure>
      </PreferenceGroup>
    </div>
  )
}
