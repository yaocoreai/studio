import {layerRef} from '../ui/layers'
import {relayOverlay} from '../sdk/overlay'
import {granted} from '../contracts/view-grants.mjs'
import {isProtectedSlot} from '../contracts/slot-policy.mjs'
import React, { useEffect, useRef, useState } from 'react'
import {
  currentText,
  copyText,
  ResourceLink,
  ViewRetention,
  ViewerSelection,
  useStudio,
  type Contribution,
  type Snapshot,
} from '@studio/sdk/react'
import { Registry, protectedOwner } from '../core'
import {
  BookOpen,
  Boxes,
  Home,
  Palette,
  Shapes,
  Columns3,
  PanelsTopLeft,
  Folder,
} from 'lucide-react'
const icons: Record<string, any> = {
  BookOpen,
  Boxes,
  Home,
  Palette,
  Shapes,
  Columns3,
  PanelsTopLeft,
  Folder,
}
export type Model = Snapshot & { bundled: Record<string, Contribution[]> }
export const shell = 'http://127.0.0.1:' + location.port
export const embedded = window !== window.top
export const send = (type: string, params: object = {}) =>
  window.top!.postMessage({ type, ...params }, shell)
export function prepare(data: Snapshot) {
  const bundled: Model['bundled'] = {}
  for (const p of data.plugins.filter((p) => p.active && p.viewBundle))
    bundled[p.id] = p.contributions || []
  return {
    ...data,
    bundled: Object.fromEntries(
      data.plugins.filter((p) => bundled[p.id]).map((p) => [p.id, bundled[p.id]]),
    ),
  }
}
function Frame({
  owner,
  index,
  row,
  props,
}: {
  owner: string
  index: number
  row: Contribution
  props: any
}) {
  const s = useStudio()
  const plugin = s.plugins.find((p) => p.id === owner)!
  const origin = plugin.origin!
  const selection = useRef<React.ContextType<typeof ViewerSelection>>(null)
  selection.current = React.useContext(ViewerSelection)
  const navigate = useRef<React.ContextType<typeof ResourceLink>>(null)
  navigate.current = React.useContext(ResourceLink)
  const linkSource = s.resourceLinks && granted(plugin,'resource.links') &&
    (row.slot === 'resource.views' || props.forwardResourceLinks === true) &&
    !props.item?.guarded && !props.item?.blocked && !props.item?.sourceBlob
    ? props.item?.path : undefined
  const report = React.useContext(ViewRetention)
  const retention =
    row.slot === 'resource.views' && plugin.active &&
    !props.item?.guarded && !props.item?.blocked && !props.item?.sourceBlob ? report : null
  const ref = useRef<HTMLIFrameElement>(null)
  const [open, set] = useState(false)
  const settings = row.surface === 'settings'
  const [height, resize] = useState(1)
  const overlay = row.surface === 'overlay'
  const entry = row.surface === 'button'
  const ready = useRef(false)
  const resultHandler = useRef(props.onViewResult)
  resultHandler.current = props.onViewResult
  const sendProps = () => {
    const {onViewResult, forwardResourceLinks, ...data} = props
    if (props.item?.sourceBlob && !granted(plugin, 'protection.viewer')) return
    if (ready.current) ref.current?.contentWindow?.postMessage({ type: 'props', props: data }, origin)
  }
  // Only a trusted resource host may supply the path. Never accept clipboard data from a child.
  const copyPath =
    row.slot === 'resource.views' &&
    plugin.active &&
    plugin.viewBundle &&
    s.resourceLinks &&
    !props.item?.sourceBlob &&
    !props.item?.guarded &&
    !props.item?.blocked
      ? props.item?.path
      : undefined
  useEffect(() => {
    if (plugin.active && ref.current)
      return relayOverlay(ref.current,origin,['notice','confirm','choose','hint','anchor'],owner)
  }, [origin,owner,plugin.active])
  useEffect(sendProps, [JSON.stringify(props)])
  // Rebinding clipboard or navigation handlers must not release a live veto.
  useEffect(() => () => retention?.(true), [owner, plugin.origin, retention])
  useEffect(() => {
    const receive = (e: MessageEvent) => {
      if (e.origin !== plugin.origin || e.source !== ref.current?.contentWindow) return
      if (e.data?.type === 'studio-view-result' && plugin.active && document.activeElement === ref.current) {
        resultHandler.current?.(e.data.value)
        return
      }
      if (
        e.data?.type === 'choose-viewer' &&
        row.slot === 'resource.views' &&
        document.activeElement === ref.current &&
        navigator.userActivation?.isActive
      ) {
        selection.current?.(e.data.owner, e.data.id)
        return
      }
      if (e.data?.type === 'resource-link') {
        if (linkSource && typeof e.data.href === 'string' && e.data.href.length <= 2048 &&
            navigator.userActivation?.isActive && ref.current?.getClientRects().length)
          navigate.current?.(linkSource, e.data.href)
        return
      }
      if (e.data?.type === 'copy-resource-path' && e.ports[0]) {
        const reply = (ok: boolean) => {
          e.ports[0].postMessage(ok)
          e.ports[0].close()
        }
        if (
          typeof copyPath !== 'string' ||
          !copyPath ||
          /[\\\x00-\x1f]/.test(copyPath) ||
          copyPath.split('/').some((part: string) => !part || part === '.' || part === '..') ||
          document.activeElement !== ref.current ||
          !document.hasFocus() ||
          !navigator.userActivation?.isActive
        )
          return reply(false)
        void copyText(copyPath).then(
          () => reply(true),
          () => reply(false),
        )
        return
      }
      if (e.data?.type === 'view-retention') retention?.(e.data.retain === true)
      if (e.data?.type === 'overlay') set(!!e.data.open)
      if (settings && e.data?.type === 'settings-height' && Number.isFinite(e.data.height))
        resize(Math.max(1, Math.min(100000, Math.ceil(e.data.height))))
    }
    window.addEventListener('message', receive)
    return () => {
      window.removeEventListener('message', receive)
    }
  }, [owner, plugin.origin, settings, retention, copyPath, linkSource])
  useEffect(() => {
    if (!overlay || !open || !ref.current) return
    const release=layerRef(ref.current)
    ref.current.contentWindow?.postMessage({type:'overlay-active'},origin)
    return release
  }, [open, overlay,origin])
  return (
    <iframe
      ref={ref}
      title={
        currentText(plugin.title || owner) +
        (row.title && row.title !== plugin.title ? ' · ' + currentText(row.title) : '')
      }
      allow={granted(plugin,'clipboard.write') ? 'clipboard-write' : undefined}
      data-plugin={owner}
      data-surface={row.surface || 'page'}
      className="plugin-frame"
      tabIndex={overlay && !open ? -1 : undefined}
      aria-hidden={(overlay && !open) || undefined}
      style={
        overlay
          ? {
              position: 'fixed',
              inset: 0,
              width: '100%',
              height: '100%',
              zIndex: 41,
              pointerEvents: open ? 'auto' : 'none',
              visibility: open ? 'visible' : 'hidden',
            }
          : entry
            ? { width: row.width || 34, height: 38, flex: 'none' }
            : settings
              ? { height, flex: 'none' }
              : undefined
      }
      src={plugin.origin + '/?version=' + encodeURIComponent(plugin.version) + '#' + index}
      onLoad={() => {
        ready.current = true
        sendProps()
      }}
    />
  )
}
const cached = new Map<string, React.ComponentType<any>>()
export function register(reg: Registry, data: Model, own: string, local: Contribution[]) {
  const live = new Set<string>()
  for (const [owner, rows] of Object.entries(data.bundled))
    rows.forEach((row, index) => {
      if (row.slot === 'settings.content' && row.id !== owner) return
      const plugin = data.plugins.find(p=>p.id===owner)
      const identity = granted(plugin, isProtectedSlot(row.slot)?'protection.filter':'protection.viewer') ? owner : undefined
      if (owner === own) {
        const implementation = local.find((item) => item.slot === row.slot && item.id === row.id)
        if (implementation || !row.render)
          reg.add({ ...implementation, ...row, owner, [protectedOwner]: identity })
        return
      }
      const Icon = icons[row.glyph]
      const when = row.match
        ? ({ item }: any) =>
            !!item && item.dir === row.match.dir && row.match.extensions.includes(item.ext)
        : undefined
      const key = JSON.stringify([owner, plugin?.generation, plugin?.version, index, row])
      live.add(key)
      const view =
        cached.get(key) ??
        (!row.render
          ? undefined
          : row.surface === 'glyph'
            ? (props: any) => (Icon ? <Icon size={props.size} color="var(--link)" /> : null)
            : (props: any) => <Frame {...{ owner, row, index, props }} />)
      if (view) cached.set(key, view)
      reg.add({
        ...row,
        owner,
        [protectedOwner]: identity,
        when,
        view,
        icon: Icon ? <Icon /> : undefined,
      })
    })
  for (const key of cached.keys()) if (!live.has(key)) cached.delete(key)
}
export function useOverlay(active: boolean) {
  useEffect(() => {
    if (!active) return
    let last = false
    const origin = new URL(document.referrer).origin
    const sync = () => {
      const open = !!document.querySelector('[data-studio-layer]')
      if (open === last) return
      last = open
      parent.postMessage({ type: 'overlay', open }, origin)
    }
    const focus = (event:MessageEvent) => {
      if (event.origin!==origin || event.source!==parent || event.data?.type!=='overlay-active') return
      const top=document.querySelector<HTMLElement>('[data-studio-layer]:not([inert])')
      if(!top||top.contains(document.activeElement))return
      const field=top.querySelector<HTMLElement>('[data-autofocus]:enabled,input:not([type=hidden]):enabled,textarea:enabled,[data-dialog-actions] button:enabled')
      ;(field??top).focus({preventScroll:true})
    }
    window.addEventListener('studio-layers',sync)
    window.addEventListener('message',focus)
    sync()
    return () => {
      window.removeEventListener('studio-layers',sync)
      window.removeEventListener('message',focus)
      if (last) parent.postMessage({ type: 'overlay', open: false }, origin)
    }
  }, [active])
}
