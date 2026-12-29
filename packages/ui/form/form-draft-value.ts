import type { FormObjectValue } from './types'

function serializeFormObjectDraft(value: unknown): string {
  try {
    return JSON.stringify(value ?? {})
  } catch {
    return ''
  }
}

export function isPlainDraftObject(value: unknown): value is FormObjectValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

export function sameFormObjectDraftValue(
  before: unknown,
  after: unknown,
  seen = new WeakMap<object, WeakSet<object>>(),
): boolean {
  if (Object.is(before, after)) return true
  if (!before || !after || typeof before !== 'object' || typeof after !== 'object') return false
  if (Array.isArray(before) || Array.isArray(after)) {
    if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) return false
  } else if (!isPlainDraftObject(before) || !isPlainDraftObject(after)) {
    return serializeFormObjectDraft(before) === serializeFormObjectDraft(after)
  }
  const visited = seen.get(before) ?? new WeakSet<object>()
  if (visited.has(after)) return true
  visited.add(after)
  seen.set(before, visited)
  const keys = Object.keys(before)
  const left = before as Record<string, unknown>
  const right = after as Record<string, unknown>
  return (
    keys.length === Object.keys(after).length &&
    keys.every(
      (key) => Object.hasOwn(right, key) && sameFormObjectDraftValue(left[key], right[key], seen),
    )
  )
}
