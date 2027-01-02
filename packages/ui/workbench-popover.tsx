import { useEffect, type ReactNode } from 'react'
import { Popover } from 'radix-ui'
import { usePopoverAnchor } from '@studio/sdk/react'
import { PopoverContent } from './shadcn/popover'
/** An anchored custom form rendered in the contributing plugin's workbench overlay. */
export function WorkbenchPopover({
  command,
  label,
  children,
}: {
  command: string
  label: string
  children: (close: () => void) => ReactNode
}) {
  const { rect, close } = usePopoverAnchor(command)
  useEffect(() => {
    if (!rect) return
    let frame = 0
    const dismiss = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!document.hasFocus()) close()
      })
    }
    window.addEventListener('blur', dismiss)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('blur', dismiss)
    }
  }, [!!rect])
  if (!rect) return null
  return (
    <Popover.Root
      open
      modal
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Popover.Anchor virtualRef={{ current: { getBoundingClientRect: () => rect } }} />
      <PopoverContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        align="start"
        side="bottom"
        sideOffset={6}
        collisionPadding={8}
        aria-label={label}
        style={{
          padding: 0,
          width: 'min(264px, calc(100vw - 16px))',
          maxHeight: 'var(--radix-popover-content-available-height)',
          overflowY: 'auto',
        }}
      >
        {children(close)}
      </PopoverContent>
    </Popover.Root>
  )
}
