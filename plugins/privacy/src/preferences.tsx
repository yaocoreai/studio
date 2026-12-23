import { GrantSettings } from './grants'
import { PreferenceGroup, Disclosure } from '@studio/ui'
import { useAccess } from './access'
import { RulePreview, Rules } from './fields'
import { AiSettings } from './ai'
import { Vault } from './vault'

export default function Preferences() {
  const access = useAccess()
  return (
    <div className="preference-stack">
      <Vault settings />
      {access && <GrantSettings key={access.id} token={access.token} />}
      <PreferenceGroup title={"Data redaction"} card={false}>
        {access ? <Rules token={access.token} /> : <RulePreview />}
        <Disclosure title={"AI redaction"}>
          <AiSettings key={access?.id} />
        </Disclosure>
      </PreferenceGroup>
    </div>
  )
}
