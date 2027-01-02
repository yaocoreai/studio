import { useStudio, useTranslation } from '@studio/sdk/react'
import { PreferenceGroup, PreferenceRow, SegmentedControl } from '@studio/ui'

export default function Preferences() {
  const { config, configure } = useStudio()
  const t = useTranslation()
  const label = t("Default folder view")
  return (
    <PreferenceGroup title={"Folder view"}>
      <PreferenceRow label={label}>
        <SegmentedControl
          label={label}
          options={[
            { value: 'grid', label: t("Cards") },
            { value: 'list', label: t("List") },
          ]}
          value={config.grid === false ? 'list' : 'grid'}
          onChange={(value) => configure('grid', value === 'grid')}
        />
      </PreferenceRow>
    </PreferenceGroup>
  )
}
