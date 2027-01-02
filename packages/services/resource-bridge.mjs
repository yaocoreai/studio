import { parseResourceRange } from '../contracts/uri.mjs'
import { dirname, resolve } from 'node:path'
import { check } from '../contracts/index.mjs'
import { filePath, fileUri, resolveResource, parseResource } from '../contracts/resources.mjs'
export function treePage(result) {
  check(Array.isArray(result?.items) && result.items.length <= 500, 'INVALID_OUTPUT')
  const ids = new Set()
  const items = result.items.map((item) => {
    check(
      typeof item?.id === 'string' &&
        item.id.length > 0 &&
        item.id.length <= 256 &&
        !ids.has(item.id) &&
        typeof item.label === 'string' &&
        item.label.length > 0 &&
        item.label.length <= 512 &&
        typeof item.uri === 'string' &&
        item.uri.length <= 8192 &&
        (item.expandable === undefined || typeof item.expandable === 'boolean') &&
        (item.openable === undefined || typeof item.openable === 'boolean'),
      'INVALID_OUTPUT',
    )
    ids.add(item.id)
    parseResource(item.uri)
    return {
      id: item.id,
      label: item.label,
      uri: item.uri,
      expandable: item.expandable === true,
      openable: item.openable !== false,
    }
  })
  const { nextCursor } = result
  check(
    nextCursor === undefined ||
      (typeof nextCursor === 'string' && nextCursor.length > 0 && nextCursor.length <= 2048),
    'INVALID_OUTPUT',
  )
  return { items, nextCursor }
}

export function resourceBridge({
  snapshot,
  files,
  root,
  readonly,
  bindings,
  services,
  projectAt,
  mounted,
  external,
  allowed = () => false,
  hasDraft = () => false,
}) {
  return async ({ channel, operation, uri, id, payload = {}, project }, caller) => {
    const view = channel === 'view'
    if (!view) check(['cli', 'mcp'].includes(channel), 'PERMISSION_DENIED')
    const plugins = snapshot().filter((p) => p.active)
    if (view) {
      check(typeof uri === 'string' || project !== undefined, 'INVALID_INPUT')
      check(
        plugins.includes(caller) &&
          caller.services?.includes('resource') &&
          caller.permissions?.includes('read') &&
          !id &&
          ['list', 'stat', 'open', 'read', 'write'].includes(operation),
        'PERMISSION_DENIED',
      )
      if (operation === 'write') check(caller.permissions?.includes('write'), 'PERMISSION_DENIED')
    }
    let projectOwner
    if (project !== undefined) {
      check(view, 'PERMISSION_DENIED')
      check(
        operation === 'list' && uri === undefined && typeof project === 'string',
        'INVALID_INPUT',
      )
      const item = projectAt(project)
      check(item.hostedTree && item.projectType, 'NOT_FOUND')
      projectOwner = item.projectType.split(':')[0]
      uri =
        'studio://' + projectOwner + '/' + fileUri(resolve(root,item.path)).slice('studio://file/'.length)
    }
    check(!(id !== undefined && uri !== undefined), 'INVALID_INPUT')
    if (operation === 'discover') {
      const delegated=external && allowed()
      return plugins.map((p) => ({
        id: p.id,
        externalOpen: !!p.externalOpen,
        services: (p.provides ?? [])
          .filter(
            (s) =>
              s.expose?.includes(channel) &&
              s.visibility !== 'private' &&
              ((s.runtime ?? 'host') === 'host' || (s.runtime==='server' && p.server && delegated)),
          )
          .map(({ id, input, output, protocol, resourceOperation, effect }) => ({
            id,
            input,
            output,
            protocol,
            resourceOperation,
            effect,
          })),
      }))
    }
    check(payload && typeof payload === 'object' && !Array.isArray(payload), 'INVALID_INPUT')
    let owner, row
    if (uri !== undefined) {
      check(['stat', 'list', 'read', 'write', 'open'].includes(operation), 'UNSUPPORTED')
      if(uri.startsWith('studio://resource/')){
        check(mounted,'PROVIDER_UNAVAILABLE')
        const result=await mounted.call(uri,operation,payload)
        if(view && operation==='list')return {items:result.filter(r=>!r.blocked&&!r.guarded).map(r=>({
          id:r.uri,label:r.name,uri:r.mountUri??r.uri,expandable:r.dir,openable:!r.dir||!!r.projectType&&!r.mountUri,
        }))}
        return result
      }
      ;({ owner, row } = resolveResource(plugins, uri, operation, bindings))
      if (projectOwner) check(owner?.id === projectOwner, 'PROVIDER_INACTIVE')
      if (row.local) {
        check(payload.encoding === undefined && payload.sync === undefined, 'UNSUPPORTED')
        const path = filePath(uri)
        const range = parseResourceRange(uri)
        if (range) check(['stat','read','write'].includes(operation),'INVALID_URI')
        const write = operation === 'write'
        function validate() {
          if (view) check(snapshot().includes(caller) && caller.active,'PROVIDER_INACTIVE')
          if (write) {
            check(!readonly,'READ_ONLY')
            check(!hasDraft(path),'UNSAVED_CHANGES')
            check(typeof payload?.revision === 'string' && payload.revision,'REVISION_REQUIRED')
          }
        }
        if (operation === 'open') throw Error('VIEW_REQUIRED')
        if (operation === 'list') {
          const entries = files.list(path)
          if (!view) return entries
          const cursor = payload.cursor ?? '0'
          check(typeof cursor === 'string' && /^\d{1,8}$/.test(cursor), 'INVALID_INPUT')
          const offset = Number(cursor)
          const items = entries
            .slice(offset, offset + 200)
            .filter((i) => !i.blocked && !i.guarded)
            .map((i) => ({
              id: i.name,
              label: i.name,
              uri: fileUri(resolve(root, i.path)),
              expandable: i.dir,
              openable: true,
            }))
          return {
            items,
            nextCursor: offset + 200 < entries.length ? String(offset + 200) : undefined,
          }
        }
        if (path === '/' && operation === 'stat')
          return { dir: true, path, name: '/' }
        check(path, 'INVALID_INPUT')
        if (operation === 'stat') {
          const parent = dirname(path)
          const item = files.list(parent === '.' ? '' : parent).find((item) => item.path === path)
          check(item && !item.blocked && !item.guarded, 'NOT_FOUND')
          return view ? {...item,...files.metadata(path)} : item
        }
        validate()
        if (range) return files.range({path,uri,range,write,payload,validate})
        if (operation === 'read') return files.read(path)
        check(files.read(path).editableText, 'READ_ONLY')
        return files.save(
          { path, text: payload.text, revision: payload.revision },
          { requireUnchangedText: true },
        )
      }
      payload = { ...payload, uri }
      id = owner.id + '.' + row.id
    } else {
      check(typeof id === 'string' && !operation, 'INVALID_INPUT')
      owner = plugins.find((p) => p.id === id.split('.')[0])
      row = owner?.provides?.find((s) => owner.id + '.' + s.id === id && !s.resourceOperation)
    }
    if(!view && !operation && row?.runtime==='server' && external) {
      check(row.expose?.includes(channel) && row.visibility!=='private','PERMISSION_DENIED')
      check(typeof payload.project==='string' && payload.project.length>0 &&
        !payload.project.split('/').some(x=>!x || x==='.' || x==='..' || x==='.studio') &&
        !/[\\\x00-\x1f]/.test(payload.project),'INVALID_PROJECT')
      check(allowed(), 'PERMISSION_DENIED')
      check(!readonly || row.effect !== 'write', 'READ_ONLY')
      return external(owner, row, channel, payload, allowed)
    }
    check(
      (view
        ? !!row?.resourceOperation && (row.effect !== 'write' || operation === 'write')
        : row?.expose?.includes(channel)) &&
        row.input &&
        row.output &&
        row.visibility !== 'private' &&
        (row.runtime ?? 'host') === 'host' &&
        (row.kind ?? 'service') === 'service' &&
        !row.permissions?.length,
      'PERMISSION_DENIED',
    )
    check(!readonly || row.effect !== 'write', 'READ_ONLY')
    check(row.effect !== 'interactive', 'VIEW_REQUIRED')
    if (operation === 'write') {
      check(typeof payload.text === 'string', 'INVALID_INPUT')
      check(files.filter('file.beforeWrite', uri, payload.text) === payload.text, 'FILTER_CHANGED')
    }
    const result = await services.call({ active: true, consumes: [id] }, id, payload, false, undefined, operation ? channel : undefined)
    if (view) check(snapshot().includes(caller) && caller.active, 'PROVIDER_INACTIVE')
    if (operation === 'list') return treePage(result)
    if (operation === 'read') {
      check(typeof result?.text === 'string', 'INVALID_OUTPUT')
      const filtered = files.filter('file.afterRead', uri, {
        text: result.text,
        editableText: false,
        revision: result.revision,
      })
      if (result.encoding === 'base64') {
        check(!view && !filtered.protectedFields && filtered.text === result.text &&
          filtered.revision === result.revision, 'FILTER_CHANGED')
        const bytes = Buffer.from(result.text, 'base64')
        check(bytes.length && bytes.length <= 8388608 && bytes.toString('base64') === result.text,'INVALID_OUTPUT')
        const output = files.filter('file.beforeExport',uri,Buffer.from(bytes))
        check(Buffer.isBuffer(output) && output.equals(bytes),'FILTER_CHANGED')
        return { text: result.text, revision: result.revision, encoding: 'base64', size: bytes.length,
          ...(typeof result.state === 'string' ? {state:result.state} : {}) }
      }
      return { text: filtered.text, revision: filtered.revision }
    }
    return result
  }
}
