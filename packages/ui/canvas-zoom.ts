import { useEffect, type Dispatch, type SetStateAction, type RefObject } from 'react'
import { zoomAt as zoomViewport, type Viewport } from '@studio/sdk/react'

/** Zoom at the pointer without intercepting input inside editable controls. */
export function useCanvasZoom(
  world: RefObject<HTMLElement | null>,
  enabled: boolean,
  dragging: RefObject<unknown>,
  pan: Dispatch<SetStateAction<Viewport>>,
) {
  useEffect(() => {
    const canvas = world.current
    if (!canvas || !enabled) return
    function zoomAt(event: MouseEvent, factor: number) {
      const rect = canvas!.getBoundingClientRect()
      const x = event.clientX - rect.left,
        y = event.clientY - rect.top
      pan((previous) => {
        // Fit can start below the manual zoom minimum.
        const z = Math.min(3, Math.max(Math.min(previous.z, 0.25), previous.z * factor))
        return zoomViewport(previous, { x, y }, z)
      })
    }
    let gestureScale = 0
    function wheel(event: WheelEvent) {
      if (
        !event.deltaY ||
        (event.target instanceof Element &&
          event.target.closest('textarea,input,select,[contenteditable=true]'))
      )
        return
      event.preventDefault()
      if (dragging.current || gestureScale) return
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas!.clientHeight : 1
      // Chromium and Firefox deliver trackpad pinch as a Ctrl+wheel event.
      const delta = event.deltaY * unit * (event.ctrlKey ? 0.01 : 0.002)
      zoomAt(event, Math.exp(-Math.max(-0.5, Math.min(0.5, delta))))
    }
    // WebKit sends a cumulative scale for each native trackpad gesture.
    function gesture(event: Event) {
      event.preventDefault()
      const input = event as MouseEvent & { scale: number }
      if (event.type === 'gestureend') {
        gestureScale = 0
        return
      }
      if (!Number.isFinite(input.scale) || input.scale <= 0) return
      if (event.type === 'gesturechange' && gestureScale && !dragging.current)
        zoomAt(input, input.scale / gestureScale)
      gestureScale = input.scale
    }
    const gestures = ['gesturestart', 'gesturechange', 'gestureend']
    canvas.addEventListener('wheel', wheel, { passive: false })
    for (const type of gestures) canvas.addEventListener(type, gesture, { passive: false })
    return () => {
      canvas.removeEventListener('wheel', wheel)
      for (const type of gestures) canvas.removeEventListener(type, gesture)
    }
  }, [world, enabled, dragging, pan])
}
