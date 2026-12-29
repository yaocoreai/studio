// Persisted template IDs should not look like numeric contact data. Sample
// another UUID before serialization, never change user values or filter rules.
export function createResourceId() {
  let id
  do {
    id = crypto.randomUUID()
  } while (/\d{7}/.test(id))
  return id
}

const validKey = (k) =>
  /^[a-zA-Z][\w-]{0,63}$/.test(k) && !Object.hasOwn(Object.prototype, k) && k !== 'prototype'
const check = (v) => {
  if (!v) throw Error('INVALID_INPUT')
}
export function fieldState(field, values) {
  const when = (rule, fallback) =>
    rule === undefined
      ? fallback
      : Object.entries(rule).every(
          ([key, value]) => Object.hasOwn(values, key) && values[key] === value,
        )
  return {
    visible: when(field.visibleWhen, true),
    disabled: field.readOnly === true || when(field.disabledWhen, false),
    required: when(field.requiredWhen, false),
  }
}
export function formValues(schema, uiSchema = {}, input = {}, name = '', validate = true) {
  check(
    schema?.type === 'object' &&
      schema.properties &&
      typeof schema.properties === 'object' &&
      !Array.isArray(schema.properties) &&
      input &&
      typeof input === 'object' &&
      !Array.isArray(input),
  )
  const props = schema.properties,
    values = {},
    result = {}
  check(uiSchema && typeof uiSchema === 'object' && !Array.isArray(uiSchema))
  check(
    schema.required === undefined ||
      (Array.isArray(schema.required) && schema.required.every((k) => Object.hasOwn(props, k))),
  )
  check(Object.keys(input).every((k) => Object.hasOwn(props, k)) && Object.keys(props).length <= 64)
  for (const [key, p] of Object.entries(props)) {
    check(
      validKey(key) &&
        ['string', 'number', 'integer', 'boolean', 'array', 'object'].includes(p.type),
    )
    const ui = uiSchema[key] || {}
    check(typeof ui === 'object' && !Array.isArray(ui))
    check(
      ui.labels === undefined ||
        (Array.isArray(ui.labels) && ui.labels.every((v) => typeof v === 'string')),
    )
    check(ui.widget === undefined || typeof ui.widget === 'string')
    check(!ui.defaultFrom || (ui.defaultFrom === 'name' && p.type === 'string'))
    if (p.default !== undefined) {
      check(
        p.type === 'array'
          ? Array.isArray(p.default) && p.default.every((v) => typeof v === 'string')
          : p.type === 'integer'
            ? Number.isInteger(p.default)
            : typeof p.default === p.type && p.default !== null,
      )
    }
    check(
      (p.title === undefined || typeof p.title === 'string') &&
        (p.description === undefined || typeof p.description === 'string'),
    )
    check(
      !p.enum ||
        (Array.isArray(p.enum) &&
          p.enum.length > 0 &&
          p.enum.length <= 256 &&
          p.enum.every((v) => ['string', 'number', 'boolean'].includes(typeof v))),
    )
    if (p.type === 'object' && !validate) formValues(p, ui.fields, {}, name, false)
    for (const rule of [ui.visibleWhen, ui.requiredWhen, ui.disabledWhen])
      if (rule !== undefined)
        check(
          rule &&
            typeof rule === 'object' &&
            Object.keys(rule).every((k) => Object.hasOwn(props, k)),
        )
    values[key] = Object.hasOwn(input, key)
      ? input[key]
      : ui.defaultFrom === 'name'
        ? name
        : p.default
  }
  for (const [k, p] of Object.entries(props)) {
    const ui = uiSchema[k] || {},
      state = fieldState(ui, values)
    if (!state.visible || state.disabled) {
      if (validate)
        check(
          !Object.hasOwn(input, k) || input[k] === (ui.defaultFrom === 'name' ? name : p.default),
        )
      if (state.visible && values[k] !== undefined) result[k] = values[k]
      continue
    }
    let v = values[k]
    if (validate) {
      const required = schema.required?.includes(k) || state.required
      if (v === undefined) {
        check(!required)
        continue
      }
      if (p.type === 'object') v = formValues(p, ui.fields, v, name)
      else if (p.type === 'array')
        check(
          Array.isArray(v) &&
            v.length <= (p.maxItems ?? 100) &&
            v.length >= (p.minItems ?? 0) &&
            v.every((x) => typeof x === 'string' && x.length <= 4096),
        )
      else if (p.type === 'string')
        check(
          typeof v === 'string' &&
            (!required || v.trim()) &&
            v.length >= (p.minLength ?? 0) &&
            v.length <= (p.maxLength ?? 65536),
        )
      else if (p.type === 'boolean') check(typeof v === 'boolean')
      else
        check(
          Number.isFinite(v) &&
            (p.type !== 'integer' || Number.isInteger(v)) &&
            v >= (p.minimum ?? -Infinity) &&
            v <= (p.maximum ?? Infinity),
        )
      check(!p.enum || p.enum.includes(v))
    }
    if (v !== undefined) result[k] = v
  }
  return result
}
