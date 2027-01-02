// Build-time shorthand. Installed and third-party manifests use the same JSON schemas.
export function capabilities(meta, declare) {
  const schema = (s) => {
    if (typeof s === 'string') return { type: s }
    if (Array.isArray(s)) return { type: 'array', items: schema(s[0]) }
    const properties = {},
      required = []
    for (const [name, value] of Object.entries(s)) {
      const key = name.replace(/\?$/, '')
      if (key === name) required.push(key)
      properties[key] = schema(value)
    }
    return { type: 'object', properties, required }
  }
  function example(s, key = '') {
    if (s.type === 'object')
      return Object.fromEntries(s.required.map((k) => [k, example(s.properties[k], k)]))
    if (s.type === 'array') return [example(s.items, key)]
    if (s.type === 'string') return '<' + (key || 'text') + '>'
    if (s.type === 'boolean') return false
    return 0
  }
  const add = (kind, id, title, input, output, permission, effect = 'read', command = id) => {
    
    const row = {
      id,
      title,
      titleEn: title,
      kind,
      version: 1,
      command,
      runtime: kind === 'action' ? 'view' : 'server',
      effect,
      permissions: permission ? permission.split(' ') : [],
      input: schema(input),
      output: schema(output),
    }
    row.example = JSON.stringify(example(row.input))
    ;(meta.provides ??= []).push(row)
    return row
  }
  declare({
    publish(definition) {
      ;(meta.contracts ??= []).push(definition)
    },
    service: (...args) => add('service', ...args),
    action: (id, title, input, command, permission, output = 'boolean') =>
      add('action', id, title, input, output, permission, 'interactive', command),
    context: (id, title, output, permission, command) =>
      add('context', id, title, {}, output, permission, 'read', command),
    event: (id, title, permission, command, input = {}) =>
      add('event', id, title, input, 'string', permission, 'read', command),
    setting: (key, title, value, options) => {
      
      ;(meta.exposes.settings ??= []).push({
        key,
        title,
        titleEn: title,
        type: typeof value,
        enum: options,
        default: value,
        access: 'readwrite',
      })
    },
  })
  return meta
}
