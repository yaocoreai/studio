import { useLayoutEffect, useRef, useState } from 'react'
import { zoomAt, type Point } from '@studio/sdk/react'

export function useMapViewport(dragging: boolean) {
  const board = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(100)
  const current = useRef(100)
  function scale(percent: number, pointer?: Point) {
    const el = board.current,
      map = content.current
    const next = Math.max(50, Math.min(200, percent))
    if (!el || !map || !Number.isFinite(next) || next === current.current) return
    const rect = el.getBoundingClientRect()
    const origin = map.getBoundingClientRect()
    const anchor = pointer ?? {
      x: rect.left + el.clientWidth / 2,
      y: rect.top + el.clientHeight / 2,
    }
    const target = zoomAt(
      { x: origin.left, y: origin.top, z: current.current / 100 },
      anchor,
      next / 100,
    )
    // Apply each delta before the next trackpad event, even when React batches renders.
    current.current = next
    map.style.zoom = next + '%'
    const after = map.getBoundingClientRect()
    el.scrollBy(after.left - target.x, after.top - target.y)
    setZoom(next)
  }
  useLayoutEffect(() => {
    const element = board.current
    if (!element) return
    const el = element
    let gestureScale = 0
    // Scroll offsets and client coordinates are both CSS pixels, independent of map zoom.
    let pan: { id: number; x: number; y: number } | undefined
    function start(event: PointerEvent) {
      if (pan || dragging || gestureScale || event.button !== 0 || !event.isPrimary) return
      if (
        event.target instanceof Element &&
        event.target.closest('button,input,textarea,[contenteditable=true]')
      )
        return
      el.setPointerCapture(event.pointerId)
      pan = {
        id: event.pointerId,
        x: el.scrollLeft + event.clientX,
        y: el.scrollTop + event.clientY,
      }
      el.style.cursor = 'grabbing'
    }
    function move(event: PointerEvent) {
      if (!pan || pan.id !== event.pointerId) return
      el.scrollTo(pan.x - event.clientX, pan.y - event.clientY)
    }
    function stop() {
      if (!pan) return
      const { id } = pan
      pan = undefined
      el.style.cursor = 'grab'
      if (el.hasPointerCapture(id)) el.releasePointerCapture(id)
    }
    function end(event: PointerEvent) {
      if (event.pointerId !== pan?.id) return
      // Some webviews coalesce all intermediate moves on short drags.
      if (event.type === 'pointerup') move(event)
      stop()
    }
    function wheel(event: WheelEvent) {
      if (!event.deltaY || event.target instanceof HTMLInputElement) return
      event.preventDefault()
      if (pan || dragging || gestureScale) return
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientHeight : 1
      const delta = event.deltaY * unit
      if (event.shiftKey) {
        el.scrollBy(0, delta)
        return
      }
      const speed = event.ctrlKey ? 0.01 : 0.002
      scale(current.current * Math.exp(Math.max(-0.5, Math.min(0.5, -delta * speed))), {
        x: event.clientX,
        y: event.clientY,
      })
    }
    function gesture(event: Event) {
      if (event.target instanceof HTMLInputElement) return
      event.preventDefault()
      if (event.type === 'gestureend') {
        gestureScale = 0
        return
      }
      const e = event as MouseEvent & { scale: number }
      if (!Number.isFinite(e.scale) || e.scale <= 0) return
      if (event.type === 'gesturechange' && gestureScale && !dragging && !pan)
        scale((current.current * e.scale) / gestureScale, { x: e.clientX, y: e.clientY })
      gestureScale = e.scale
    }
    const gestures = ['gesturestart', 'gesturechange', 'gestureend']
    const ends = ['pointerup', 'pointercancel', 'lostpointercapture'] as const
    el.addEventListener('pointerdown', start)
    el.addEventListener('pointermove', move)
    for (const name of ends) el.addEventListener(name, end)
    window.addEventListener('blur', stop)
    el.addEventListener('wheel', wheel, { passive: false })
    for (const name of gestures) el.addEventListener(name, gesture, { passive: false })
    return () => {
      stop()
      el.removeEventListener('pointerdown', start)
      el.removeEventListener('pointermove', move)
      for (const name of ends) el.removeEventListener(name, end)
      window.removeEventListener('blur', stop)
      el.removeEventListener('wheel', wheel)
      for (const name of gestures) el.removeEventListener(name, gesture)
    }
  }, [dragging])
  return { board, content, zoom, scale }
}
