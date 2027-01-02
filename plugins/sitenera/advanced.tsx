import { createContext, useContext, type ReactNode } from 'react'
import { useStudio } from '@studio/sdk/react'
import { Button } from '@studio/ui'
import labels from './languages/studio-delivery.json'

export const AdvancedMode = createContext(false)

export function AdvancedButton({ toggle }: { toggle: () => void }) {
  const lang = useStudio().config.language?.split('-')[0] as keyof typeof labels
  const t = labels[lang] ?? labels.en
  const open = useContext(AdvancedMode)
  return (
    <Button variant="ghost" aria-expanded={open} onClick={toggle}>
      {open ? t.less : t.advanced}
    </Button>
  )
}

// Keep process handles, in-progress forms and pending requests alive while collapsed.
export function Advanced({
  children,
  visible = false,
}: {
  children: ReactNode
  visible?: boolean
}) {
  const open = useContext(AdvancedMode)
  return <div className={open || visible ? 'contents' : 'hidden'}>{children}</div>
}
