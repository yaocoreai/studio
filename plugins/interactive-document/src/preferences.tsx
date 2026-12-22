import { PreferenceGroup, Slider } from '@studio/ui'
import { useStudio } from '@studio/sdk'
import { Input, PreferenceSwitch, SelectField } from '@studio/ui'
import { documentViews } from './model'

export default function Preferences() {
  const { config, configure } = useStudio()
  return (
    <>
      <PreferenceGroup title={"Project settings"}>
        <div className="setting">
          <span>Open by default</span>
          <SelectField
            label={"Open by default"}
            className="w-40"
            items={documentViews}
            value={config.boardFirst ? 'board' : 'canvas'}
            onValueChange={(value) => configure('boardFirst', value === 'board')}
          />
        </div>
        <label className="setting">
          Project entry
          <Input
            className="max-w-60"
            placeholder="index.mdx"
            value={config.documentEntry ?? ''}
            onChange={(e) => configure('documentEntry', e.target.value)}
          />
        </label>
        <small>Use a project-relative path. If blank or missing, the project entry is used.</small>
        <PreferenceSwitch
          label={"Follow interface language"}
          value={config.followDocumentLanguage ?? true}
          onChange={(value) => configure('followDocumentLanguage', value)}
        />
        <small>Use the interface language for the default project view. Files opened manually keep their own paths and permissions.</small>
      </PreferenceGroup>
      <PreferenceGroup title={"Canvas"}>
        <PreferenceSwitch
          label={"Canvas grid"}
          value={config.canvasDots ?? true}
          onChange={(v) => configure('canvasDots', v)}
        />
        <label className="setting">
          Grid spacing
          <Slider
            label={"Grid spacing"}
            className="max-w-32 min-w-16"
            min={16}
            max={48}
            value={[config.dotGap ?? 24]}
            onValueChange={([value]) => configure('dotGap', value)}
          />
          {config.dotGap ?? 24} px
        </label>
      </PreferenceGroup>
    </>
  )
}
