import { OfficeSettings } from './onlyoffice'
import { formats } from './viewers'
import { useStudio } from '@studio/sdk/react'
import { PreferenceGroup, PreferenceSwitch } from '@studio/ui'

export default function Preferences() {
  const { config, configure } = useStudio()
  return (
    <>
      <PreferenceGroup title={"Editor"}>
        <PreferenceSwitch
          label={"Wrap lines"}
          value={config.wrapLines ?? true}
          onChange={(value) => configure('wrapLines', value)}
        />
        <PreferenceSwitch
          label={"Code editor"}
          value={config.codeEditor ?? true}
          onChange={(v) => configure('codeEditor', v)}
        />
      </PreferenceGroup>
      <OfficeSettings />
      <PreferenceGroup title={"Preview formats"}>
        {formats.map(([kind, title]) => (
          <PreferenceSwitch
            key={kind}
            label={title}
            value={config['preview.' + kind] ?? true}
            onChange={(v) => configure('preview.' + kind, v)}
          />
        ))}
      </PreferenceGroup>
    </>
  )
}
