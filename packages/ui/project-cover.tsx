import { useState } from 'react'
import { GlyphLayers3 as Layers3 } from './glyphs'

export function ProjectCover({ src, className }: { src?: string; className?: string }) {
  const [failed, setFailed] = useState<string>()
  if (src && src !== failed && /^data:image\/(webp|jpeg|png);base64,/.test(src))
    return (
      <img
        alt=""
        className={className + ' object-cover'}
        src={src}
        onError={() => setFailed(src)}
      />
    )
  return (
    <span
      aria-hidden
      className={
        className +
        ' relative grid place-items-center overflow-hidden bg-gradient-to-br from-indigo-100 via-sky-100 to-teal-100 text-indigo-800'
      }
    >
      <span className="absolute -bottom-1/2 -left-1/4 h-full w-full -rotate-12 rounded-[45%] bg-indigo-300/40" />
      <span className="absolute -right-1/4 -top-1/2 h-full w-full rotate-12 rounded-[45%] bg-white/50" />
      <Layers3 className="relative size-7" />
    </span>
  )
}
