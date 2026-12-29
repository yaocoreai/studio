import { resolveContract } from '../contracts/resources.mjs'
import { interfaceLanguage } from '../contracts/configuration.mjs'
import { check } from '../contracts/index.mjs'
import { matches } from '../contracts/descriptors.mjs'
import { FilteredWriteError, hash } from './files.mjs'

// Only modules bundled by Studio may execute here. Installed code stays in the host.
export function publicAPI({
  snapshot,
  readonly,
  files,
  isProject,
  identify,
  projectAt,
  setting,
  verify,
  invoke,
  bindings = {},
  changed,
  eventStamp,
  modules = new Map(),
}) {
  const external = new WeakMap()
  function resolve(caller, { id, version, payload = {}, kind = 'service' }, probe = false) {
    const { plugins } = snapshot()
    const delegated=external.get(caller)
    check(caller?.active && (delegated || plugins.includes(caller)), 'PROVIDER_INACTIVE')
    const contract = typeof id === 'object' && id
    if (contract) {
      const target = resolveContract(plugins, id, bindings)
      check(
        caller.consumes?.some((d) => d?.contract === id.contract && d.version === id.version),
        'PERMISSION_DENIED',
      )
      check((target.row.kind ?? 'service') === kind && target.row.runtime !== 'view', 'UNSUPPORTED')
      version = id.version
      id = target.owner.id + '.' + target.row.id
    } else {
      check(typeof id === 'string', 'INVALID_INPUT')
    }
    const owner = plugins.find((p) => p.id === id.split('.')[0])
    check(!owner || owner.active, 'PROVIDER_INACTIVE')
    const row = owner?.provides?.find(
      (r) => owner.id + '.' + r.id === id && (r.kind || 'service') === kind,
    )
    check(row, 'SERVICE_NOT_FOUND')
    check(row.runtime !== 'server' || modules.get(owner.id)?.active === true, 'PERMISSION_DENIED')
    check(
      caller === owner ||
        (row.visibility !== 'private' && (contract || caller.consumes?.includes(id))),
      'PERMISSION_DENIED',
    )
    check(
      (row.permissions || []).every((p) => caller.permissions?.includes(p)),
      'PERMISSION_DENIED',
    )
    check(version === undefined || version === (row.version || 1), 'INCOMPATIBLE_VERSION')
    check(
      !readonly ||
        (row.effect !== 'write' &&
          !(row.permissions || []).some((p) => p === 'write' || p.endsWith('.write'))),
      'READ_ONLY',
    )
    if(delegated){
      check(owner===delegated.owner && row===delegated.row && delegated.allowed(), 'PERMISSION_DENIED')
      verify(owner)
    } else verify(caller, owner)
    if (!probe && row.input) check(matches(row.input, payload), 'INVALID_INPUT')
    return { owner, row }
  }
  return {
    resolve,
    external(owner,row,channel,payload,allowed) {
      check(owner?.server && row?.runtime==='server' && row.kind==='service' && row.visibility!=='private' &&
        ['cli','mcp'].includes(channel) && row.expose?.includes(channel) && allowed(),'PERMISSION_DENIED')
      const id=owner.id+'.'+row.id
      const caller={active:true,id:'@'+channel,permissions:row.permissions,consumes:[id]}
      external.set(caller,{owner,row,allowed})
      return this.call(caller,{id,payload},undefined,true)
    },
    call: async function call(caller, args, host, nested = false) {
      const { owner, row } = resolve(caller, args)
      // View event commands are declarative. No action or host runs to read a marker.
      if (row.kind === 'event' && row.runtime === 'view')
        return hash(JSON.stringify([owner.generation, eventStamp?.(args)]))
      if (row.runtime === 'view') throw Error('VIEW_UNAVAILABLE')
      if (row.runtime !== 'server') return host.call(caller, args.id, args.payload)
      const module = modules.get(owner.id)
      check(typeof module.execute === 'function', 'UNAVAILABLE')
      const { plugins, state, config, name } = snapshot()
      check(plugins.includes(owner) && (external.has(caller)||plugins.includes(caller)), 'PROVIDER_INACTIVE')
      const active = plugins.filter((p) => p.active)
      const entries = (slot) =>
        active.flatMap((p) =>
          (p.contributions || [])
            .filter((r) => r.slot === slot)
            .map((r) => ({ ...r, owner: p.id })),
        )
      const context = {
        name,
        readonly,
        config: {
          ...config,
          language: interfaceLanguage(config.language, entries('ui.languages')),
        },
        state,
        entries,
        identify,
        isProject,
        projectAt,
        caller: caller.id,
        invoke() {
          resolve(caller, args)
          check(invoke && !nested, 'UNAVAILABLE')
          return invoke(owner, caller, row, args.payload ?? {})
        },
        delegate(provider, command, payload) {
          check(!nested && provider !== owner.id && row.effect === 'write', 'PERMISSION_DENIED')
          const target = { id: provider + '.' + command, payload }
          const next = resolve(caller, target)
          check(next.owner.id === provider && next.row.effect === 'write', 'PERMISSION_DENIED')
          return call(caller, target, host, true)
        },
        setting: (key) => setting(owner, key),
        plugins: active.map(({ id, title }) => ({ id, title: title || id })),
        files: {
          list: files.list,
          importData(path, binary) {
            check(row.permissions?.includes('read'), 'PERMISSION_DENIED')
            if (!binary) return files.filter('file.beforeImport', path, files.read(path).text)
            const data = files.snapshot(path, 32 * 1024 * 1024, false, false)
            const read = files.filter('file.afterRead', path, {
              bytes: data.bytes,
              revision: data.revision,
              text: '',
            })
            check(
              Buffer.isBuffer(read.bytes) && !read.text && !read.protectedFields,
              'PROTECTED_RESOURCE',
            )
            return files.filter('file.beforeImport', path, read.bytes)
          },
          exportData(path, body, binary) {
            check(
              row.effect === 'write' && row.permissions?.includes('write') && !readonly,
              'PERMISSION_DENIED',
            )
            resolve(caller, args)
            const bytes = files.filter('file.beforeExport', path, Buffer.from(body))
            check(Buffer.isBuffer(bytes) && bytes.length <= 8388608, 'INVALID_INPUT')
            if (!binary)
              return files.save(
                { path, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) },
                { requireUnchangedText: true },
              )
            files.createExclusive(path, files.filter('file.beforeWrite', path, bytes))
          },
          checkNew: (path) => {
            check(!readonly, 'READ_ONLY')
            files.createExclusive(path)
          },
          read: files.read,
          overview: files.overview,
          stamp: files.stamp,
          save: (data) => {
            check(row.effect === 'write' && !readonly, 'PERMISSION_DENIED')
            resolve(caller, args)
            return files.save(data, { requireUnchangedText: true })
          },
        },
      }
      let result
      try {
        result = await module.execute(row.command, args.payload ?? {}, context)
      } catch (e) {
        if (e instanceof FilteredWriteError) throw Error('PROTECTED_RESOURCE')
        if (
          /^(VERSION_CONFLICT|READ_ONLY|PERMISSION_DENIED|INVALID_INPUT|PROTECTED_RESOURCE|NOT_FOUND|INVALID_PROJECT|INVALID_BOARD|UNAVAILABLE)$/.test(
            e.message,
          )
        )
          throw e
        throw Error('UNAVAILABLE')
      }
      check(
        snapshot().plugins.includes(owner) && (external.has(caller)||snapshot().plugins.includes(caller)),
        'PROVIDER_INACTIVE',
      )
      if(external.has(caller)) resolve(caller,args)
      if (row.kind === 'event') result = hash(JSON.stringify([owner.generation, result]))
      if (row.output) check(matches(row.output, result), 'INVALID_OUTPUT')
      if (row.effect === 'write') changed?.()
      return result
    },
  }
}
