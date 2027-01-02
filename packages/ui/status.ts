import { GlyphCircleCheck as CircleCheck, GlyphCirclePause as CirclePause, GlyphCircleSlash as CircleSlash, GlyphCircleX as CircleX, GlyphInfo as Info, GlyphLoaderCircle as LoaderCircle, GlyphTriangleAlert as TriangleAlert } from './glyphs'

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
