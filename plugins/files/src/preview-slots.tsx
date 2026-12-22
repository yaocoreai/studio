import {
  createContext,
  useContext,
  useState,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { createPortal } from 'react-dom'

type Target = HTMLSpanElement | null
type Mount = Dispatch<SetStateAction<Target>>
const Targets = createContext<{
  toolbar: Target
  status: Target
  mountTools: Mount
  mountStatus: Mount
} | null>(null)

// Only the local slot views receive DOM refs. Slot props remain serializable.
export function PreviewSlots({ children }: { children: ReactNode }) {
  const [toolbar, mountTools] = useState<Target>(null)
  const [status, mountStatus] = useState<Target>(null)
  return (
    <Targets.Provider value={{ toolbar, status, mountTools, mountStatus }}>
      {children}
    </Targets.Provider>
  )
}

export function PreviewControls({ tools, status }: { tools: ReactNode; status?: ReactNode }) {
  const targets = useContext(Targets)
  return (
    <>
      {targets?.toolbar && createPortal(tools, targets.toolbar)}
      {targets?.status && createPortal(status, targets.status)}
    </>
  )
}

const condition = { kind: ['model', 'dxf', 'office', 'pdf', 'audio', 'video', 'font', 'text-prefix'] }
export default [
  {
    slot: 'file.toolbar',
    id: 'files.preview-tools',
    condition,
    view: function Tools() {
      const targets = useContext(Targets)
      return targets && <span className="contents" ref={targets.mountTools} />
    },
  },
  {
    slot: 'file.status',
    id: 'files.preview-status',
    condition: { kind: condition.kind.filter((kind) => kind !== 'font') },
    view: function Status() {
      const targets = useContext(Targets)
      return targets && <span ref={targets.mountStatus} />
    },
  },
]
