import { Input, PreferenceGroup, PreferenceRow, PreferenceSwitch, Slider } from '@studio/ui'
import { useStudio } from '@studio/sdk/react'

export default function Preferences() {
  const { config, configure } = useStudio()
  return (
    <>
      <PreferenceGroup title={'Canvas'}>
        <PreferenceSwitch
          label={'Canvas grid'}
          value={config.canvasDots ?? true}
          onChange={(v) => configure('canvasDots', v)}
        />
        <PreferenceRow label="Grid spacing">
          <Slider
            label={'Grid spacing'}
            className="w-32 min-w-16"
            min={16}
            max={48}
            value={[config.dotGap ?? 24]}
            onValueChange={([value]) => configure('dotGap', value)}
          />
          {config.dotGap ?? 24} px
        </PreferenceRow>
      </PreferenceGroup>
    </>
  )
}
