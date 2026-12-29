import {
  CircleCheck,
  CirclePause,
  CircleSlash,
  CircleX,
  Info,
  LoaderCircle,
  TriangleAlert,
} from 'lucide-react'

export const statusIcons = {
  info: Info,
  pending: LoaderCircle,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleX,
  cancelled: CircleSlash,
  paused: CirclePause,
}
export type StatusTone = keyof typeof statusIcons
