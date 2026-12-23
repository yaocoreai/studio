import { Input, PreferenceGroup, PreferenceRow, PreferenceSwitch, SelectField, Slider } from '@studio/ui'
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
            value={config.boardFirst ? 'board' : 'canvas'}
            onValueChange={(value) => configure('boardFirst', value === 'board')}
          />
        </PreferenceRow>
        <PreferenceRow label="Project entry" htmlFor="document-entry" description="Use a project-relative path. If blank or missing, the project entry is used.">
          <Input
            id="document-entry"
            className="max-w-60"
            placeholder="index.mdx"
            value={config.documentEntry ?? ''}
            onChange={(e) => configure('documentEntry', e.target.value)}
          />
        </PreferenceRow>
        <PreferenceSwitch
          label={"Follow interface language"}
          description="Use the interface language for the default project view. Files opened manually keep their own paths and permissions."
          value={config.followDocumentLanguage ?? true}
          onChange={(value) => configure('followDocumentLanguage', value)}
        />
      </PreferenceGroup>
      <PreferenceGroup title={"Canvas"}>
        <PreferenceSwitch
          label={"Canvas grid"}
          value={config.canvasDots ?? true}
          onChange={(v) => configure('canvasDots', v)}
        />
        <PreferenceRow label="Grid spacing">
          <Slider
            label={"Grid spacing"}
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
