import { currentText } from '@studio/sdk/react'
import { type ComponentProps, type ReactNode, type KeyboardEventHandler } from 'react'
import { Sheet, Modal } from './index'
export function t(text: string, values?: Record<string, unknown>) {
  return currentText(text).replace(/\{(\w+)\}/g, (all, key) => String(values?.[key] ?? all))
}
export const msg = (text: string) => text
export const useT = () => t
export const useUiText = useT
export const useUiMessage = t
export const translateNode = (value: ReactNode) => (typeof value === 'string' ? t(value) : value)
export const useUiNode = translateNode
export const formatCount = (n: number) => n.toLocaleString()
export const formatCompactCount = (n: number) => n.toLocaleString(undefined, { notation: 'compact' })
export const mimeTypeEssence = (type: string) => type.split(';')[0].trim().toLowerCase()
export function formatBytes(n: number) {
  const i = n > 0 ? Math.min(4, Math.floor(Math.log(n) / Math.log(1024))) : 0
  return (
    (n / 1024 ** i).toLocaleString(undefined, { maximumFractionDigits: 1 }) +
    ' ' +
    ['B', 'KiB', 'MiB', 'GiB', 'TiB'][i]
  )
}

export function PageSheet({
  headerExtra,
  children,
  description,
  bodyClassName,
  onClosed,
  ...props
}: ComponentProps<typeof Sheet> & {
  headerExtra?: ReactNode
  description?: ReactNode
  bodyClassName?: string
  onClosed: () => void
}) {
  return (
    <Sheet {...props} onCloseAutoFocus={onClosed}>
      {headerExtra}
      <div className={bodyClassName}>
        {translateNode(description)}
        {children}
      </div>
    </Sheet>
  )
}
export function PageDialog({
  children,
  onKeyDown,
  description,
  ...props
}: ComponentProps<typeof Modal> & {
  description: string
  onKeyDown: KeyboardEventHandler<HTMLDivElement>
}) {
  return (
    <Modal wide {...props}>
      <div className="relative overflow-hidden" onKeyDown={onKeyDown}>
        <span className="sr-only">{description}</span>
        {children}
      </div>
    </Modal>
  )
}
