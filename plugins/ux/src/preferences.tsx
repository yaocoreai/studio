import { PreferenceGroup, PreferenceRow, PreferenceSwitch, SelectField, Slider } from '@studio/ui'
import { useStudio } from '@studio/sdk'
import { documentViews } from './model'

export default function Preferences() {
  const { config, configure } = useStudio()
  return (
    <>
      <PreferenceGroup title={"Project settings"}>
        <PreferenceRow label="Open by default">
          <SelectField
            label={"Open by default"}
            className="w-40"
            items={documentViews}
            value={config.uxBoardFirst ? 'board' : 'canvas'}
            onValueChange={(value) => configure('uxBoardFirst', value === 'board')}
          />
        </PreferenceRow>
      </PreferenceGroup>
      <PreferenceGroup title={"Canvas"}>
        <PreferenceSwitch
          label={"Canvas grid"}
          value={config.uxCanvasDots ?? true}
          onChange={(v) => configure('uxCanvasDots', v)}
        />
        <PreferenceRow label="Grid spacing">
          <Slider
            label={"Grid spacing"}
            className="w-32 min-w-16"
            min={16}
            max={48}
            value={[config.uxDotGap ?? 24]}
            onValueChange={([value]) => configure('uxDotGap', value)}
          />
          {config.uxDotGap ?? 24} px
        </PreferenceRow>
      </PreferenceGroup>
    </>
  )
}
