import { maskSensitiveText } from './fields.mjs'
// Public inspection is stateless. Never instantiate a vault or expose a private rule oracle.
export function execute(id, { text, path }, { files, invoke }) {
  if (id === 'download-bearer' || id === 'read-bearer' || id === 'request-bearer') return invoke({ resource: true })
  if (!['get-capabilities', 'inspect-resource', 'inspect-text', 'redact-text', 'validate-redaction'].includes(id))
    return invoke()
  if (id === 'get-capabilities') return { localOnly: true, privateRules: false, reveal: false }
  if (id === 'inspect-resource') {
    const item = files.list(path.split('/').slice(0, -1).join('/')).find((i) => i.path === path)
    if (!item || item.blocked) throw Error('NOT_FOUND')
    return { guarded: !!item.guarded }
  }
  if (text.length > 65536) throw Error('INVALID_INPUT')
  const masked = maskSensitiveText(text, {})
  return id === 'redact-text'
    ? { text: masked, redacted: masked !== text }
    : { matched: masked !== text }
}
