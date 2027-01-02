import { useEffect, useRef, useState, useMemo } from 'react'
import { GlyphDownload as Download, GlyphZoomIn as ZoomIn, GlyphZoomOut as ZoomOut } from './glyphs'
import { IconButton, Modal } from './index'
import { ErrorState, LoadingState } from './empty-state'
import { useLabels } from './workbench'
import { useStudio } from '@studio/sdk/react'
import type { Diagram, renderer } from './diagram-renderer'

export function useDiagrams() {
  const t = useLabels()
  const dark = useStudio().config.theme === 'dark'
  const engine = useRef<ReturnType<typeof renderer> | null>(null)
  const [current, show] = useState<Diagram>()
  const [zoom, scale] = useState(100)
  useEffect(
    () => () => {
      engine.current?.close()
      engine.current = null
    },
    [],
  )
  function open(image: Diagram) {
    scale(100)
    show(image)
  }
  async function draw(text: string, signal: AbortSignal) {
    const { renderer } = await import('./diagram-renderer')
    signal.throwIfAborted()
    engine.current ??= renderer()
    return engine.current.render(text, dark, signal)
  }
  const viewer = current && (
    <Modal
      wide
      title={t('Mermaid diagram')}
      open
      onOpenChange={(value) => {
        if (!value) show(undefined)
      }}
    >
      <div className="flex items-center justify-center gap-2 p-2">
        <IconButton label={t('Zoom out')} disabled={zoom <= 50} onClick={() => scale(zoom - 25)}>
          <ZoomOut />
        </IconButton>
        <span>{zoom}%</span>
        <IconButton label={t('Zoom in')} disabled={zoom >= 400} onClick={() => scale(zoom + 25)}>
          <ZoomIn />
        </IconButton>
        <IconButton
          label={t('Export SVG')}
          onClick={() => {
            const link = document.createElement('a')
            link.href = current.url
            link.download = 'diagram.svg'
            link.click()
          }}
        >
          <Download />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <img
          alt={t('Mermaid diagram')}
          src={current.url}
          style={{ width: zoom + '%', maxWidth: 'none', margin: 'auto' }}
        />
      </div>
    </Modal>
  )
  const client = useMemo(() => ({ dark, draw, open }), [dark])
  return { client, viewer }
}

export function MermaidDiagram({
  text,
  diagrams,
}: {
  text: string
  diagrams: ReturnType<typeof useDiagrams>['client']
}) {
  const t = useLabels()
  const [image, set] = useState<Diagram | null>()
  useEffect(() => {
    const controller = new AbortController()
    set(undefined)
    diagrams.draw(text, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) set(value)
      },
      () => {
        if (!controller.signal.aborted) set(null)
      },
    )
    return () => controller.abort()
  }, [text, diagrams])
  if (image === undefined)
    return <LoadingState compact>{t('Drawing diagram…')}</LoadingState>
  if (!image)
    return (
      <div>
        <ErrorState compact>
          {t(
            'Cannot draw the diagram. Check the Mermaid syntax and content limits.',
          )}
        </ErrorState>
        <pre>{text}</pre>
      </div>
    )
  return (
    <a
      href="#diagram"
      title={t('Enlarge diagram')}
      onClick={(event) => {
        event.preventDefault()
        diagrams.open(image)
      }}
    >
      <img
        alt={t('Mermaid diagram')}
        src={image.url}
        style={{ width: '100%', maxHeight: 420, objectFit: 'contain', cursor: 'zoom-in' }}
      />
    </a>
  )
}
