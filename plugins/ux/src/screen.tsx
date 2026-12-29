import { useEffect, useState } from 'react'
import { readStream } from '@studio/sdk'
import { Button, ErrorState, IconButton } from '@studio/ui'
import { Eye, EyeOff } from 'lucide-react'
import type { Spot } from './page'
type Rect = Omit<Spot, 'target'>
export function Picture({
  path,
  alt,
  loaded,
}: {
  path: string
  alt: string
  loaded: (ratio: number) => void
}) {
  const [url, set] = useState('')
  const [error, fail] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    let src = ''
    readStream(path, { signal: controller.signal })
      .then(async (download) => {
        const blob = await new Response(download.stream).blob()
        if (controller.signal.aborted) return
        src = URL.createObjectURL(blob)
        set(src)
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message)
      })
    return () => {
      controller.abort()
      if (src) URL.revokeObjectURL(src)
    }
  }, [path])
  useEffect(() => {
    if (error) loaded(0)
  }, [error])
  if (error) return <ErrorState>{error}</ErrorState>
  return url ? (
    <img
      className="block w-full"
      alt={alt}
      draggable={false}
      src={url}
      onLoad={(e) => loaded(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)}
      onError={() => fail('Cannot read image')}
    />
  ) : null
}

export function style(r: Rect) {
  return {
    left: r.x * 100 + '%',
    top: r.y * 100 + '%',
    width: r.width * 100 + '%',
    height: r.height * 100 + '%',
  }
}
export function Visibility({ visible, toggle }: { visible: boolean; toggle: () => void }) {
  return (
    <IconButton
      label={visible ? 'Hide hotspots' : 'Show hotspots'}
      aria-pressed={visible}
      onClick={toggle}
    >
      {visible ? <EyeOff /> : <Eye />}
    </IconButton>
  )
}
export function Hotspots({
  spots,
  visible,
  drawing = false,
  activate,
  editable = false,
}: {
  spots: Spot[]
  visible: boolean
  drawing?: boolean
  activate: (spot: Spot, i: number) => void
  editable?: boolean
}) {
  return (
    <>
      {spots.map((spot, i) => (
        <Button
          key={i}
          aria-label={spot.name || spot.target}
          data-hotspot={i}
          variant="unstyled"
          disabled={drawing}
          className="absolute overflow-hidden border-0 p-0 focus-visible:ring-2 focus-visible:ring-blue-500"
          style={{
            ...style(spot),
            position: 'absolute',
            padding: 0,
            minWidth: 0,
            minHeight: 0,
            cursor: editable ? 'move' : 'pointer',
            background: visible ? 'rgba(59,130,246,.22)' : 'transparent',
            pointerEvents: drawing ? 'none' : undefined,
            touchAction: editable ? 'none' : undefined,
            outline: visible ? '1px solid #3b82f6' : undefined,
          }}
          onClick={() => activate(spot, i)}
        >
          {visible && (
            <span className="pointer-events-none truncate rounded bg-blue-600 px-1 text-xs text-white">
              {spot.target}
            </span>
          )}
          {editable && (
            <span
              data-corner=""
              className="absolute bottom-0 right-0 size-3 cursor-se-resize bg-blue-600"
            />
          )}
        </Button>
      ))}
    </>
  )
}
