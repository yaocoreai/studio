import { useStudio, useTranslation } from '@studio/sdk'
import { PreferenceGroup, SegmentedControl } from '@studio/ui'

export default function Preferences() {
  const { config, configure } = useStudio()
  const t = useTranslation()
  const label = t("Default folder view")
  return (
    <PreferenceGroup title={"Folder view"}>
      <div className="setting flex-wrap gap-2">
        <span>{label}</span>
        <SegmentedControl
          label={label}
          options={[
            { value: 'grid', label: t("Cards") },
            { value: 'list', label: t("List") },
          ]}
          value={config.grid === false ? 'list' : 'grid'}
          onChange={(value) => configure('grid', value === 'grid')}
        />
      </div>
    </PreferenceGroup>
  )
}
