import {granted} from '../contracts/view-grants.mjs'
import {applyAppearance} from './appearance'
import { interfaceLanguage, layers, mergeLayers, selectProvider } from '../contracts/configuration.mjs'
import {
  allowedInInput,
  passwordTarget,
  resolveBindings,
  accelerators,
  validShortcutSettings,
  shortcutOptions,
  shortcutStroke,
} from '../contracts/keybindings.mjs'
import { matches } from '../contracts/matches.mjs'
import { actionTarget } from './action-target'
import { currentText, setCurrentLanguage } from '@studio/sdk/react'
import { prepare, register, send, embedded, shell, useOverlay, type Model } from './frames'
import { Guest } from './guest'
import { observeView, probeView } from './view-probe'
import React, { useEffect, useState, useMemo, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ContextAPI,
  Slot,
  type Snapshot,
  type NoticeTone,
  type ShellEvent,
  type Contribution,
  type Meta,
  useStudio,
} from '@studio/sdk/react'
import { Registry } from '../core'
import { TranslationContext } from '../sdk/translation-context'
import { translate } from '../sdk/i18n'

const productTitle = document.title
const token = document.querySelector<HTMLMetaElement>('meta[name=studio]')!.content
async function api(op: string, args?: unknown, signal?: AbortSignal) {
  if (embedded && op === 'clientRequest') {
    const watching = (args as { watch?: boolean })?.watch === true
    signal?.throwIfAborted()
    const requestId = crypto.randomUUID()
    return new Promise((resolve, reject) => {
      let acknowledged = false
      const timer = watching ? undefined : setTimeout(() => {
        cleanup()
        reject(Error(acknowledged ? 'Client request timed out' : 'Studio window did not respond'))
      }, 120000)
      function cancel() {
        cleanup()
        if (watching) send('stopClientWatch', { requestId })
        reject(new DOMException('Cancelled', 'AbortError'))
      }
      function cleanup() {
        clearTimeout(timer)
        window.removeEventListener('message', receive)
        signal?.removeEventListener('abort', cancel)
        window.removeEventListener('pagehide', cancel)
      }
      function receive(event: MessageEvent) {
        if (event.source !== window.top || event.origin !== shell) return
        const reply = event.data
        if (reply?.type !== 'clientReply' || reply.requestId !== requestId) return
        if (reply.pending) {
          acknowledged = true
          return
        }
        cleanup()
        if (reply.error) reject(Error(reply.error))
        else resolve(reply.value)
      }
      window.addEventListener('message', receive)
      signal?.addEventListener('abort', cancel, { once: true })
      window.addEventListener('pagehide', cancel)
      try {
        send('clientRequest', { requestId, request: args })
      } catch (error) {
        cleanup()
        reject(error)
      }
    })
  }
  const r = await fetch('/api', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'X-Studio': token },
    body: JSON.stringify({ op, args }),
  })
  const obj = await r.json()
  if (!r.ok) throw Error(obj.error)
  return obj.value
}
function guest(meta: Meta, reg: Registry) {
  for (const row of meta.viewBundle ? [] : meta.contributions || []) {
    if (row.slot === 'settings.content' && row.id !== meta.id) continue
    const View = ({ item, details }: any) => (
      <Guest
        key={item?.path}
        meta={meta}
        item={item}
        slot={row.slot}
        details={details}
        width={row.surface === 'button' ? row.width || 34 : undefined}
      />
    )
    reg.add({ ...row, owner: meta.id, view: row.render ? View : undefined })
  }
  for (const c of meta.commands || []) {
    const id = meta.id + '.' + c.id
    reg.command(id, async (payload: any) =>
      api('execute', {
        id: meta.id,
        command: c.id,
        path: payload?.dir ? undefined : payload?.path,
        payload,
        version: meta.version,
      }),
    )
  }
}
export function start(own = '', local: Contribution[] = []) {
  const index = Number(location.hash.slice(1))
  let mounted: Contribution | undefined
  let surface: Contribution['surface']
  const tab = crypto.randomUUID()
  const mode = new URLSearchParams(location.search).get('studioApp')
  const appMode = mode === 'window' ? 'window' : 'browser'
  let session = ''
  let desktop = false
  async function connectApp() {
    if (mode !== '1' && mode !== 'window') return
    const key = 'studio.app.' + appMode
    const ticket = /^#launch=([a-f0-9-]{36})$/.exec(location.hash)?.[1]
    if (ticket) {
      history.replaceState(null, '', location.pathname + location.search)
      session = await api('appClaim', { ticket, mode: appMode })
      try {
        sessionStorage.setItem(key, session)
      } catch {}
    } else if (
      performance
        .getEntriesByType('navigation')
        .some((e) => (e as PerformanceNavigationTiming).type === 'reload')
    ) {
      session = sessionStorage.getItem(key) || ''
    }
    desktop = !!session
  }
  let switching = false
  let pending = 0
  const connections = new Map<
    Window,
    {
      origin: string
      connectionId?: string
      commands: Set<string>
      resourcePath?: string
      activity?: boolean
      clientWatch?: { requestId: string; controller: AbortController }
      acceptsStateUpdates?: boolean
    }
  >()
  const listeners = new Set<() => void>()
  const onUserActivity = (listener: () => void) => {
    listeners.add(listener)
    if (embedded && listeners.size === 1) send('watchActivity', { enabled: true })
    return () => {
      listeners.delete(listener)
      if (embedded && !listeners.size) send('watchActivity', { enabled: false })
    }
  }
  let initialProps: any
  function Runtime({ initial }: { initial: Model }) {
    const [data, update] = useState(initial),
      [event, dispatch] = useState<ShellEvent>(),
      [props, change] = useState(initialProps),
      [hash, route] = useState(embedded ? (initial as any).page : location.hash.startsWith('#open=') ? '' : location.hash.slice(1))
    const sequence = React.useRef(0)
    const notice = useCallback((message: string, tone?: NoticeTone, automatic?: boolean) => {
      dispatch({
        kind: 'notice',
        id: ++sequence.current,
        message,
        tone,
        automatic,
      })
    }, [])
    const page = hash || initial.config.startPage || initial.state.route
    const registry = useMemo(() => {
      const reg = new Registry()
      for (const p of data.catalog ?? [])
        if (p.active) for (const slot of p.exposedSlots) reg.define(slot)
      register(reg, data, own, local)
      for (const p of data.plugins.filter((x) => x.active)) guest(p, reg)
      return reg
    }, [data.revision])
    const reload = useCallback(async () => {
      if (embedded) {
        send('reload')
        return
      }
      const fresh = prepare(await api('bootstrap'))
      update((old) => ({ ...fresh, state: { ...fresh.state, ...old.state } }))
    }, [])
    const { language, messages, translator, trustedText } = useMemo(() => {
      const available = registry.get('ui.languages')
      const language = interfaceLanguage(data.config.language, available)
      const packs = available.filter(row => row.id === language)
      const order = data.config.languageProviders?.[language]
      const trusted = mergeLayers(packs.filter(row =>
        data.plugins.some(p => p.id === row.owner && p.trustedCatalog)), 'messages')
      const secure = granted(data.plugins.find(p => p.id === own), 'protection.filter')
      const messages = secure ? trusted : mergeLayers(layers(packs, data.plugins, order), 'messages')
      return { language, messages, trustedText: (text: string) => translate(language, text, trusted), translator: (text: string) => translate(language, text, messages) }
    }, [registry, data.config.language, data.config.languageProviders])
    setCurrentLanguage(language, messages)
    const editorKeys = JSON.stringify(
      Object.keys(data.state).filter((k) => k.startsWith('dirty:') && data.state[k]),
    )
    const dirty = editorKeys !== '[]'
    const unsaved = React.useRef(dirty)
    unsaved.current = dirty
    useEffect(() => {
      if (!data.styles) return
      const link = document.querySelector<HTMLLinkElement>(
        'link[rel="stylesheet"][href^="/style.css"]',
      )
      if (link) link.href = '/style.css?v=' + data.styles
    }, [data.styles])
    const configTimer = React.useRef<number | undefined>(undefined)
    const configFailed = React.useRef(false)
    useEffect(() => () => clearTimeout(configTimer.current), [event?.id])
    const confirmedWrites = React.useRef(Promise.resolve())
    const persist = useCallback((kind: 'state' | 'config', key: string, value: any) => {
      if (embedded) {
        send('persist', { kind, key, value })
        return
      }
      // Keep the current permissions visible until the server confirms the new rules.
      const confirmed = kind === 'config' && (key === 'slotAssociations' || key === 'fileRules' || key === 'contractBindings')
      if (!confirmed)
        update((prev) => ({
          ...prev,
          [kind]: kind === 'config' && key === 'language'
            ? {
                ...prev.config,
                languagePreference: value,
                language: value === 'system' ? prev.config.systemLanguage : value,
              }
            : { ...prev[kind], [key]: value },
        }))
      if (!key.startsWith('dirty:')) {
        if (kind === 'config') {
          clearTimeout(configTimer.current)
          if (!pending) configFailed.current = false
          pending++
        }
        const write = () => api(kind, { key, value })
        const request = confirmed ? confirmedWrites.current.then(write) : write()
        if (confirmed)
          confirmedWrites.current = request.then(
            () => {},
            () => {},
          )
        request
          .then((result) => {
            if (confirmed)
              update((prev) => ({
                ...prev,
                config: { ...prev.config, [key]: result },
              }))
            if (kind === 'config' && key === 'contractBindings') void reload()
            if (kind === 'config' && key === 'language' && result?.temporary) {
              configFailed.current = true
              notice(
                currentText(
                  'Language preference could not be saved. This change lasts until the server stops.',
                ),
                'warning',
              )
            }
          })
          .catch((e) => {
            if (kind === 'config') configFailed.current = true
            dispatch({
              kind: 'saveFailed',
              id: ++sequence.current,
              message: e.message,
            })
          })
          .finally(() => {
            if (kind !== 'config') return
            pending--
            if (!pending && !configFailed.current && !initial.readonly) {
              configTimer.current = window.setTimeout(
                () => dispatch({ kind: 'configSaved', id: ++sequence.current }),
                650,
              )
            }
          })
      }
    }, [])
    const run = useCallback(
      (id: string, payload?: any) => {
        if (registry.commands.has(id))
          return Promise.resolve(registry.run(id, payload))
            .then((r) => {
              if (r?.message) embedded ? send('notice', { message: r.message }) : notice(r.message)
              return r
            })
            .catch((e) =>
              embedded
                ? send('notice', { message: e.message, tone: 'error' })
                : notice(e.message, 'error'),
            )
        if (embedded) {
          send('run', { id, payload })
          return
        }
        for (const [win, c] of connections)
          if (!win.closed && c.commands.has(id) && data.plugins.some(p=>p.origin===c.origin && granted(p,'commands.receive'))) {
            win.postMessage({ type: 'invoke', id, payload }, c.origin)
            return
          }
      },
      [registry,data.plugins],
    )
    const current = React.useRef({ data, page, run, registry })
    current.current = { data, page, run, registry }
    const delivery = React.useRef<{
      id: string
      owner: string
      command: string
      verify?: boolean
      items: unknown[]
      page: string
      generation:string
      sent?: Window
      expires: number
    } | null>(null)
    function deliver() {
      const job = delivery.current
      if (!job || job.sent || Date.now() > job.expires || current.current.page !== job.page) return
      const owner = current.current.data.plugins.find(
        (p) => p.active && p.id === job.owner && p.generation===job.generation && p.externalOpen?.command===job.command,
      )
      for (const [win, c] of connections) {
        if (!win.closed && owner?.origin === c.origin && c.commands.has(job.command)) {
          job.sent = win
          win.postMessage(
            {
              type: 'deliver',
              id: job.id,
              command: job.command,
              items: job.items,
            },
            c.origin,
          )
          return
        }
      }
    }
    const available = () =>
      current.current.data.plugins.flatMap((p) =>
        p.active
          ? (p.contributes?.keybindings || [])
              .filter(
                (b) =>
                  b.scope === 'global' &&
                  [...connections].some(
                    ([w, c]) =>
                      !w.closed && p.origin === c.origin && c.commands.has('@key/' + b.id),
                  ),
              )
              .map((b) => b.id)
          : [],
      )
    function hints(ids: string[]) {
      if (embedded) return send('shortcutHints', { ids })
      for (const [w, c] of connections) {
        if (
          c.commands.has('@shortcutHints') &&
          current.current.data.plugins.some((p) => granted(p,'shortcuts.hints') && p.origin === c.origin)
        )
          w.postMessage({ type: 'shortcutHints', ids }, c.origin)
      }
    }
    function publishBindings() {
      const ids = available()
      update((prev) =>
        JSON.stringify(prev.availableBindings) === JSON.stringify(ids)
          ? prev
          : { ...prev, availableBindings: ids },
      )
    }
    const paletteSource = React.useRef<
      { owner: Window; target: Window; ids: string[] } | undefined
    >(undefined)
    function invokeBinding(id: string, source?: Meta, from?: Window) {
      const saved = paletteSource.current
      if (saved && saved.owner === from && saved.ids.includes(id)) {
        paletteSource.current = undefined
        const c = connections.get(saved.target)
        const provider = current.current.data.plugins.find(
          (p) => p.active && p.origin === c?.origin,
        )
        if (
          c &&
          !saved.target.closed &&
          c.commands.has('@key/' + id) &&
          provider?.contributes?.keybindings?.some((b) => b.id === id && b.scope === 'view')
        )
          saved.target.postMessage({ type: 'binding', id }, c.origin)
        return
      }
      if (embedded) {
        send('binding', { id })
        return
      }
      const model = current.current.data
      const target = model.plugins.find(
        (p) =>
          p.active && p.contributes?.keybindings?.some((b) => b.id === id && b.scope === 'global'),
      )
      if (!target) return
      const binding = target.contributes?.keybindings?.find((b) => b.id === id)
      // Untrusted frames can only launch their own handlers or explicitly public, argument-free launchers.
      if (
        source &&
        source.id !== target.id &&
        !binding?.publicLauncher
      )
        return
      for (const [w, c] of connections) {
        if (!w.closed && c.origin === target.origin && c.commands.has('@key/' + id)) {
          const viewCommands =
            from && source && binding?.palette
              ? (source.contributes?.keybindings || [])
                  .filter(
                    (b) =>
                      b.scope === 'view' &&
                      !('when' in b) &&
                      connections.get(from)?.commands.has('@key/' + b.id),
                  )
                  .map((b) => b.id)
              : []
          paletteSource.current =
            from && viewCommands.length ? { owner: w, target: from, ids: viewCommands } : undefined
          w.postMessage({ type: 'binding', id, viewCommands }, c.origin)
          return
        }
      }
    }
    const sync = (win: Window, origin: string, stateOnly = false) => {
      const model = current.current.data
      const target = model.plugins.find((p) => p.origin === origin)
      const scoped = granted(target,'state.read')
        ? model
        : {
            ...model,
            root: '',
            home: '',
            state: Object.fromEntries(
              Object.entries(model.state).filter(
                ([key]) => key === 'keybindings' || key.startsWith(target?.id + '.'),
              ),
            ),
            config: Object.fromEntries(
              Object.entries(model.config).filter(
                ([key]) =>
                  [
                    'keybindings',
                    'language', 'languageProviders', 'layout',
                    'theme', 'themeId','iconId','sansFont','monoFont',
                    'fontSize',
                    'compact',
                    'reduceMotion',
                    'slotAssociations',
                  ].includes(key) || key.startsWith(target?.id + '.'),
              ),
            ),
          }
      // Use the same permission projection for full snapshots and state updates.
      if (stateOnly) {
        win.postMessage({ type: 'state-update', state: scoped.state, page: current.current.page }, origin)
        return
      }
      win.postMessage(
        {
          type: 'state',
          data: { ...scoped, page: current.current.page },
        },
        origin,
      )
    }
    const lastSnapshot = React.useRef<Record<string, unknown>>({})
    useEffect(() => {
      if (embedded) return
      // A catalog, config, permission or binding change requires a fresh snapshot.
      const { state: _, ...snapshot } = data
      const previous = lastSnapshot.current
      const stateOnly = Object.keys(snapshot).length === Object.keys(previous).length &&
        Object.entries(snapshot).every(([key, value]) => Object.is(previous[key], value))
      lastSnapshot.current = snapshot
      for (const [win, c] of connections) {
        if (win.closed || !data.plugins.some((p) => p.active && p.origin === c.origin)) {
          c.clientWatch?.controller.abort()
          connections.delete(win)
        } else sync(win, c.origin, stateOnly && c.acceptsStateUpdates)
      }
      publishBindings()
      deliver()
    }, [data, page])
    useEffect(() => {
      const handler = (e: MessageEvent) => {
        const m = e.data
        if (!m || !e.source) return
        if (embedded) {
          if (
            e.source === parent &&
            m.type === 'props' &&
            (e.origin === shell || current.current.data.plugins.some((p) => p.origin === e.origin))
          )
            change(m.props)
          if (e.source !== window.top || e.origin !== shell) return
          if (m.type === 'reviewPending' && window.parent === window.top &&
              current.current.data.plugins.some(p => p.id === own && granted(p,'install.approve')))
            window.dispatchEvent(new Event('studio-install-review'))
          if (m.type === 'probeView' && e.ports[0] && mounted?.slot === 'resource.views') {
            observeView(e.ports[0])
            return
          }
          if (m.type === 'state') {
            if (!m.data.plugins.some((p: Meta) => p.id === own && p.active)) {
              change(null)
              return
            }
            update(m.data)
            route(m.data.page)
          }
          if (m.type === 'state-update') {
            update(previous => ({ ...previous, state: m.state }))
            route(m.page)
          }
          if (m.type === 'activity') listeners.forEach((listener) => listener())
          if (m.type === 'deliver') {
            Promise.resolve(current.current.run(m.command, m.items)).then((results) =>
              send('delivered', { id: m.id, results }),
            )
          }
          if (m.type === 'public-action' && e.ports[0]) {
            const port = e.ports[0]
            const cancel = new AbortController()
            port.onmessage = () => cancel.abort()
            Promise.resolve()
              .then(() =>
                current.current.registry.run(m.id, {
                  ...m.payload,
                  signal: cancel.signal,
                }),
              )
              .then(
                (v) =>
                  port.postMessage(
                    m.output.type === 'object'
                      ? matches(m.output, v)
                        ? { value: v }
                        : { error: 'INVALID_OUTPUT' }
                      : m.output.type === 'string'
                        ? typeof v === 'string'
                          ? { value: v }
                          : { error: 'USER_CANCELLED' }
                        : { value: v !== false },
                  ),
                (error) =>
                  port.postMessage({
                    error:
                      error instanceof Error &&
                      [
                        'USER_CANCELLED',
                        'VIEW_BUSY',
                        'VIEW_UNAVAILABLE',
                        'PERMISSION_DENIED',
                      ].includes(error.message)
                        ? error.message
                        : 'ACTION_FAILED',
                  }),
              )
              .finally(() => port.close())
          }
          if (m.type === 'shortcutHints' && registry.commands.has('@shortcutHints'))
            current.current.run('@shortcutHints', m.ids)
          if (m.type === 'binding' && current.current.registry.commands.has('@key/' + m.id))
            current.current.run('@key/' + m.id, {
              viewCommands: m.viewCommands,
            })
          if (m.type === 'anchor-port' && e.ports[0] && typeof m.id === 'string' &&
              m.id.startsWith('@anchor/') && current.current.registry.commands.has(m.id))
            current.current.registry.run(m.id, e.ports[0])
          if (m.type === 'invoke' && !String(m.id).startsWith('@'))
            current.current.run(m.id, m.payload)
          return
        }
        const win = e.source as Window
        const p = current.current.data.plugins.find(
          (x) => x.active && x.viewBundle && x.origin === e.origin,
        )
        if (!p) return
        if (m.type === 'connect') {
          // Already packaged views can announce their commands without a document ID.
          if (m.connectionId !== undefined && typeof m.connectionId !== 'string') return
          connections.get(win)?.clientWatch?.controller.abort()
          connections.set(win, { origin: e.origin, connectionId: m.connectionId, commands: new Set() })
          sync(win, e.origin)
          return
        }
        const conn = connections.get(win)
        if (!conn || conn.origin !== e.origin) return
        switch (m.type) {
          // A private UI channel between mounted views of this exact plugin.
          // It cannot invoke an action, bridge origins or acquire command grants.
          case 'anchor-port': {
            const port = e.ports[0]
            if (!port || typeof m.id !== 'string' || !m.id.startsWith('@anchor/') || m.id.length > 160) break
            const destination = [...connections].find(([target, other]) =>
              !target.closed && other.origin === conn.origin && other.commands.has(m.id))
            if (destination) destination[0].postMessage({type:'anchor-port',id:m.id},conn.origin,[port])
            else { port.postMessage('unavailable'); port.close() }
            break
          }
          case 'state-ready':
            conn.acceptsStateUpdates = true
            break
          case 'stopClientWatch':
            if (conn.clientWatch?.requestId === m.requestId) conn.clientWatch?.controller.abort()
            break
          case 'clientRequest': {
            const { requestId } = m
            if (typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(requestId)) break
            const reply = (result: object) => {
              if (connections.get(win) === conn && !win.closed)
                win.postMessage({ type: 'clientReply', requestId, ...result }, conn.origin)
            }
            if (!p.services?.includes('clientRequest')) {
              reply({ error: 'Access denied' })
              break
            }
            reply({pending:true})
            const request = m.request
            const changing = request?.navigate === true
            const handle = async () => {
              if (!desktop) return { url: location.origin }
              if (changing && (unsaved.current || pending || switching))
                throw Error('Save changes before switching sessions.')
              if (changing) switching = true
              try {
                if (request?.watch === true) {
                  conn.clientWatch?.controller.abort()
                  const controller = new AbortController()
                  conn.clientWatch = { requestId, controller }
                  try {
                    return await api('clientMessage', {
                      session, tab, mode: appMode, origin: e.origin, request,
                    }, controller.signal)
                  } finally {
                    if (conn.clientWatch?.requestId === requestId) conn.clientWatch = undefined
                  }
                }
                const result = await api('clientMessage', {
                  session,
                  tab,
                  mode: appMode,
                  origin: e.origin,
                  request,
                })
                if (!connections.has(win)) throw Error('Studio app unavailable')
                if (!result.destination) return { ...result, url: location.origin }
                if (!changing || unsaved.current || pending)
                  throw Error('Save changes before switching sessions.')
                const { destination, ticket } = result
                if (
                  !Number.isInteger(destination) ||
                  destination < 1 ||
                  destination > 65535 ||
                  !/^[a-f0-9-]{36}$/.test(ticket)
                )
                  throw Error('Studio app unavailable')
                location.replace(
                  'http://127.0.0.1:' + destination + '/?studioApp=' + mode + '#launch=' + ticket,
                )
                return { switching: true }
              } finally {
                if (changing) switching = false
              }
            }
            void handle().then(
              (value) => reply({ value }),
              (err) => reply({ error: err.message }),
            )
            break
          }
          case 'watchActivity':
            conn.activity = granted(p,'activity.receive') && m.enabled === true
            break
          case 'activity':
            if (granted(p,'activity.send')) {
              for (const [target, receiver] of connections) {
                if (target.closed) {
                  receiver.clientWatch?.controller.abort()
                  connections.delete(target)
                } else if (
                  receiver.activity &&
                  current.current.data.plugins.some(
                    (plugin) =>
                      granted(plugin,'activity.receive') && plugin.origin === receiver.origin,
                  )
                )
                  target.postMessage({ type: 'activity' }, receiver.origin)
              }
            }
            break
          case 'delivered':
            if (delivery.current?.sent === win && delivery.current.owner===p.id && delivery.current.generation===p.generation && delivery.current.id === m.id)
              void (async () => {
                const job = delivery.current!
                const viewer = job.verify && ['opened','focused'].includes(m.results?.[0])
                  ? await probeView((job.items[0] as {path:string}).path, job.expires, connections,
                    origin => current.current.data.plugins.find(x=>x.active && x.origin===origin)?.id)
                  : undefined
                await api('controlAck', { tab, id:job.id, results:m.results, ...viewer })
              })().catch(() => {})
            break
          case 'shortcutHints':
            if (
              Array.isArray(m.ids) &&
              m.ids.length <= 512 &&
              m.ids.every((id: unknown) => typeof id === 'string' && id.length <= 160)
            )
              hints(
                m.ids.filter((slot: string) => {
                  const id = slot.replace(/^\$/, '')
                  return current.current.data.plugins.some(
                    (owner) =>
                      owner.active &&
                      owner.contributes?.keybindings?.some(
                        (binding) =>
                          binding.id === id &&
                          (binding.scope === 'view'
                            ? owner.id === p.id && conn.commands.has('@key/' + id)
                            : owner.id === p.id ||
                              binding.publicLauncher),
                      ),
                  )
                }),
              )
            break
          case 'binding':
            if (typeof m.id === 'string') invokeBinding(m.id, p, win)
            break
          case 'commands':
            if (!Array.isArray(m.ids)) break
            conn.commands = new Set(m.ids)
            publishBindings()
            conn.resourcePath = m.resourcePath
            deliver()
            break
          case 'disconnect':
            // WebKit can attribute a removed child's pagehide message to its live parent.
            if (conn.connectionId !== m.connectionId) break
            conn.clientWatch?.controller.abort()
            connections.delete(win)
            publishBindings()
            break
          case 'persist':
            if (typeof m.key !== 'string') break
            if (m.key === 'contractBindings' && (!granted(p, 'state.write') ||
                !p.contributions?.some(row => row.slot === 'shell.root'))) break
            if (m.key==='keybindings') {
              if(!p.permissions?.includes('keybindings.settings.write') || !validShortcutSettings(m.value)) break
            } else if (
              !granted(p,'state.write') &&
              !m.key.startsWith(p.id + '.') &&
              !(m.kind === 'state' && m.key.startsWith('dirty:') && typeof m.value === 'boolean')
            )
              break
            if (m.kind === 'config' || m.kind === 'state') persist(m.kind, m.key, m.value)
            break
          case 'navigate':
            location.hash = m.id
            break
          case 'notice':
            notice(m.message, m.tone, m.automatic)
            break
          case 'reload':
            void reload()
            break
          case 'extension-action': {
            const port = e.ports[0]
            if (!port) break
            void api('authorizeAction', {
              origin: e.origin,
              id: m.id,
              payload: m.payload,
              version: m.version,
            })
              .then(({ origin, command, caller, input, output }) => {
                const id = '@action/' + command
                if (!connections.has(win)) throw Error('VIEW_UNAVAILABLE')
                const target = actionTarget(connections, origin, id, input.path)
                target.postMessage(
                  {
                    type: 'public-action',
                    id,
                    output,
                    payload: { input, caller },
                  },
                  origin,
                  [port],
                )
              })
              .catch((err) => {
                port.postMessage({ error: err.message })
                port.close()
              })
            break
          }
          case 'run':
            if (!granted(p,'commands.send') || typeof m.id!=='string' || m.id.startsWith('@')) break
            current.current.run(m.id, m.payload)
            break
        }
      }
      window.addEventListener('message', handler)
      if (embedded) send('state-ready')
      return () => window.removeEventListener('message', handler)
    }, [])
    useEffect(() => {
      if (!embedded) return
      const emit = () =>
        send('commands', {
          ids: [...registry.commands.keys()],
          resourcePath: mounted?.slot === 'resource.views' ? props?.item?.path : undefined,
        })
      registry.changed = emit
      emit()
      const disconnect = (event: PageTransitionEvent) => {
        if (!event.persisted) send('disconnect', { connectionId: tab })
      }
      window.addEventListener('pagehide', disconnect)
      return () => window.removeEventListener('pagehide', disconnect)
    }, [registry, props?.item?.path])
    useEffect(() => {
      if (!embedded || !initial.plugins.some((p) => p.id === own && granted(p,"activity.send"))) return
      let pending: number | undefined
      const signal = (event: Event) => {
        if (!event.isTrusted || document.hidden || pending !== undefined) return
        pending = window.setTimeout(() => {
          pending = undefined
          send('activity')
        }, 150)
      }
      const events = ['pointermove', 'pointerdown', 'keydown', 'wheel']
      for (const name of events)
        window.addEventListener(name, signal, { capture: true, passive: true })
      return () => {
        clearTimeout(pending)
        for (const name of events) window.removeEventListener(name, signal, true)
      }
    }, [])
    useEffect(() => {
      let timer: number | undefined
      let target: EventTarget | null = null
      let pendingChoices = new Map<string, string>()
      function cancel() {
        if (timer === undefined) return
        clearTimeout(timer)
        timer = undefined
        target = null
        pendingChoices = new Map()
        hints([])
      }
      const keys = (e: KeyboardEvent) => {
        if (
          !e.isTrusted ||
          e.defaultPrevented ||
          e.repeat ||
          surface === 'settings' ||
          document.hidden ||
          document.querySelector(
            '[role="dialog"]:not([data-state="closed"]),[role="alertdialog"]:not([data-state="closed"])',
          )
        )
          return
        if (['Meta', 'Shift', 'Control', 'Alt'].includes(e.key)) return
        const previous = pendingChoices
        const waiting = timer !== undefined && target === e.target
        cancel()
        if (waiting && e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          return
        }
        const { key, continuation: pending } = shortcutStroke(e, waiting)
        if (!key || passwordTarget(e)) return
        const model = current.current.data
        const options = shortcutOptions(model.config.keybindings, model.state.keybindings)
        const input = e
          .composedPath()
          .some(
            (node) =>
              node instanceof HTMLElement &&
              (node.matches('input,textarea,[role=textbox],[role=searchbox]') ||
                node.isContentEditable),
          )
        if (input && !pending && !allowedInInput(key)) return
        const prefix = !pending && key === options.leader
        const rows = accelerators(
          resolveBindings(model.plugins, model.config.keybindings, model.state.keybindings),
        )
          .filter((b) => {
            if (
              b.keys !== (pending ? 'Leader ' + key : key) &&
              !(prefix && b.keys.startsWith('Leader '))
            )
              return false
            if (b.scope === 'view')
              return (
                b.owner === own &&
                (!b.when ||
                  (e.target instanceof Element &&
                    e.target.closest('[role=treeitem] .tree-name'))) &&
                registry.commands.has('@key/' + b.id)
              )
            return (
              model.availableBindings?.includes(b.id) &&
              (!embedded ||
                b.owner === own ||
                model.plugins.some(
                  (p) =>
                    p.active &&
                    p.id === b.owner &&
                    p.contributes?.keybindings?.some((r) => r.id === b.id && r.publicLauncher),
                ))
            )
          })
          .sort((a, b) => Number(b.scope === 'view') - Number(a.scope === 'view'))
        if (prefix) {
          const choices = new Map<string, string>()
          for (const b of rows)
            if (b.keys.startsWith('Leader ') && !choices.has(b.keys))
              choices.set(b.keys, (b.column === 'secondary' ? '$' : '') + b.id)
          if (choices.size) {
            e.preventDefault()
            e.stopPropagation()
            pendingChoices = choices
            target = e.target
            timer = window.setTimeout(cancel, options.delay)
            hints([...choices.values()])
            return
          }
        }
        const binding = rows[0]
        if (!binding || (!pending && key === 'Delete' && !binding.when)) return
        // A remount or configuration change must not redirect a pending sequence.
        if (
          pending &&
          previous.get(binding.keys) !== (binding.column === 'secondary' ? '$' : '') + binding.id
        )
          return
        e.preventDefault()
        e.stopPropagation()
        if (binding.scope === 'view') current.current.run('@key/' + binding.id)
        else invokeBinding(binding.id)
      }
      window.addEventListener('keydown', keys, true)
      const events = ['blur', 'pointerdown', 'compositionstart', 'focusin', 'visibilitychange']
      events.forEach((name) => window.addEventListener(name, cancel, true))
      return () => {
        cancel()
        window.removeEventListener('keydown', keys, true)
        events.forEach((name) => window.removeEventListener(name, cancel, true))
      }
    }, [registry])
    useEffect(() => {
      if (!embedded || surface !== 'settings') return
      const root = document.getElementById('root')!
      const origin = new URL(document.referrer).origin
      const observer = new ResizeObserver(() => {
        parent.postMessage(
          {
            type: 'settings-height',
            height: root.getBoundingClientRect().height,
          },
          origin,
        )
      })
      observer.observe(root)
      return () => observer.disconnect()
    }, [])
    useOverlay(embedded && surface === 'overlay')
    useEffect(() => {
      if (!dirty || embedded) return
      const ask = (e: BeforeUnloadEvent) => {
        e.preventDefault()
        e.returnValue = ''
      }
      window.addEventListener('beforeunload', ask)
      return () => window.removeEventListener('beforeunload', ask)
    }, [dirty])
    useEffect(() => {
      if (embedded) return
      let live = true
      async function openResource() {
        const fragment = location.hash
        const id = /^#open=([a-f0-9-]{36})$/.exec(fragment)?.[1]
        if (!id) return
        const job = await api('controlResource', { id }).catch(() => null)
        if (!live || location.hash !== fragment) return
        if (!job) {
          history.replaceState(null, '', location.pathname + location.search)
          route('')
          notice(currentText('Resource unavailable'), 'error')
          return
        }
        delivery.current = job
        location.hash = job.page
        deliver()
      }
      const onHash = () => {
        if (location.hash.startsWith('#open=')) return void openResource()
        route(location.hash.slice(1))
        persist('state', 'route', location.hash.slice(1))
      }
      window.addEventListener('hashchange', onHash)
      void openResource()
      const poll = async () => {
        if (switching) return
        try {
          const current = JSON.stringify(data.config)
          const v = await api('poll', {
            current,
            tab,
            dirty,
            editors: JSON.parse(editorKeys),
            app: desktop,
            session,
            windowMode: mode === 'window',
            visible: !document.hidden,
            focused: document.hasFocus(),
          })
          if (!live) return
          if (v.reviewPending && !document.hidden) {
            const owner = data.plugins.find(p=>granted(p,'install.approve'))
            if (owner?.origin) for (const [win,c] of connections) {
              if (!win.closed && c.origin === owner.origin)
                win.postMessage({type:'reviewPending'}, c.origin)
            }
          }
          if (
            v.control &&
            v.control.expires > Date.now() &&
            v.control.id !== delivery.current?.id
          ) {
            delivery.current = v.control
            location.hash = v.control.page
            deliver()
          }
          if (v.config && !pending)
            update((old) =>
              JSON.stringify(old.config) === current ? { ...old, config: v.config, contractCatalog: v.contractCatalog } : old,
            )
          if (!dirty) {
            if (v.build !== data.build) location.reload()
            else if (v.revision !== data.revision || v.discoveryStamp !== data.discoveryStamp)
              await reload()
          }
        } catch {
          if (!data.devSession || dirty || !live) return
          try {
            const response = await fetch('/instance', {
              cache: 'no-store',
              redirect: 'error',
            })
            const next = await response.json()
            if (live && next.devSession && next.devSession !== data.devSession) location.reload()
          } catch {}
        }
      }
      const controller = new AbortController()
      async function listen() {
        while (live && !switching) {
          try {
            const res = await fetch('/api', {
              method: 'POST',
              signal: controller.signal,
              headers: {
                'Content-Type': 'application/json',
                'X-Studio': token,
              },
              body: JSON.stringify({ op: 'controlWait', args: { tab } }),
            })
            if (res.status !== 204 || !live) return
            await poll()
          } catch {
            // The ordinary poll remains active if the notification connection drops.
            return
          }
        }
      }
      void poll()
      if (desktop) void listen()
      window.addEventListener('focus', poll)
      const timer = setInterval(poll, 1800)
      return () => {
        live = false
        controller.abort()
        window.removeEventListener('focus', poll)
        clearInterval(timer)
        window.removeEventListener('hashchange', onHash)
      }
    }, [data.revision, data.discoveryStamp, editorKeys, data.config])
    useEffect(() => {
      const html = document.documentElement
      html.lang = language

      if (data.config.fontSize) html.style.fontSize = data.config.fontSize + 'px'
      html.dataset.motion = data.config.reduceMotion ? 'reduced' : 'normal'
      html.dataset.density = data.config.compact === true ? 'compact' : 'regular'
      const label = currentText(data.plugins.find((p) => p.id === own)?.title || '') || data.name
      document.title =
        (mode === 'window' && dirty ? '● ' : '') +
        (label && label !== productTitle ? label + ' · ' : '') + productTitle
    }, [data.config, language, registry, dirty])
    useEffect(()=>applyAppearance(registry,data.config),[registry,data.config.themeId,data.config.theme,data.config.fontSize,data.config.sansFont,data.config.monoFont])
    const roots = registry.get('shell.root')
    const selected = selectProvider(roots, data.config.layout)
    const value = {
      ...data,
      trustedText,
      iconPaths: useMemo(() => mergeLayers(layers(registry.get('ui.icons'), data.plugins,
        [data.config.iconId]), 'paths'), [registry, data.config.iconId]),
      shellOwner: selected?.owner,
      invokeBinding,
      resourceLinks: granted(data.plugins.find(p=>p.id===own),'resource.links'),
      config: language === data.config.language ? data.config : { ...data.config, language },
      registry,
      notice: embedded
        ? (message: string, tone?: NoticeTone, automatic?: boolean) =>
            send('notice', { message, tone, automatic })
        : notice,
      api,
      onUserActivity,
      reload,
      run,
      page,
      navigate: (id: string) => {
        if (embedded) send('navigate', { id })
        else location.hash = id
      },
      set: (k: string, v: any) => persist('state', k, v),
      configure: (k: string, v: any) => persist('config', k, v),
    }
    if (embedded) {
      const row = mounted
      if (!row?.view || !props) return null
      return (
        <TranslationContext.Provider value={translator}>
          <ContextAPI.Provider value={value}>
            <Slot {...props} name={row.slot} select={row.id} selectOwner={own} first />
          </ContextAPI.Provider>
        </TranslationContext.Provider>
      )
    }
    if (!selected) return null
    return (
      <TranslationContext.Provider value={translator}>
        <ContextAPI.Provider value={value}>
          <Slot name="shell.root" first select={selected.id} selectOwner={selected.owner} event={event} />
        </ContextAPI.Provider>
      </TranslationContext.Provider>
    )
  }
  const mount = (initial: Model) =>
    createRoot(document.getElementById('root')!).render(<Runtime initial={initial} />)
  if (!embedded) {
    async function start() {
      await connectApp().catch(() => {})
      // Allow a local upgrade to finish without reconnecting the app session.
      for (const delay of [0, 250, 750, 1500, 3000]) {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay))
        try {
          const snapshot = await api('bootstrap')
          mount(prepare(snapshot))
          return
        } catch (error) {
          if (delay === 3000) {
            document.getElementById('root')!.textContent = String(error)
            console.error(error)
          }
        }
      }
    }
    void start()
    return
  }
  let first: Model | undefined,
    source = ''
  const ready = (e: MessageEvent) => {
    if (e.source === parent && e.data?.type === 'props') {
      initialProps = e.data.props
      source = e.origin
    }
    if (e.source === window.top && e.origin === shell && e.data?.type === 'state')
      first = e.data.data
    if (
      first &&
      initialProps &&
      (source === shell || first.plugins.some((p) => p.origin === source))
    ) {
      window.removeEventListener('message', ready)
      const declared = first.bundled[own]?.[index]
      mounted = local.find((item) => item.slot === declared?.slot && item.id === declared?.id)
      surface = declared?.surface ?? mounted?.surface
      document.documentElement.dataset.surface = surface || 'page'
      mount(first)
    }
  }
  window.addEventListener('message', ready)
  send('connect', { connectionId: tab })
}
