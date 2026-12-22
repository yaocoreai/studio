import messages from './messages.mjs'

export function translate(locale: string, text: string, resources: Record<string, string> = {}) {
  if (typeof text !== 'string' || !text) return text
  const lookup = (key: string) =>
    Object.hasOwn(resources, key)
      ? resources[key]
      : Object.hasOwn(messages, key)
        ? messages[key]
        : undefined
  const direct = lookup(text)
  if (direct !== undefined) return direct
  const original = text.replace(/^Error: /, '').trim()
  const key = original.replace(/\s*\n\s*/g, ' ')
  const localized = lookup(key)
  if (localized !== undefined) return text.replace(original, () => localized)
  for (const prefix of [
    'Duplicate contribution ',
    'Duplicate command ',
    'Close ',
    'Expand ',
    'Collapse ',
    'Permissions ',
  ]) {
    if (text.startsWith(prefix))
      return (
        (lookup(prefix) ?? (lookup(prefix.trim()) ?? prefix.trim()) + ' ') +
        text.slice(prefix.length)
      )
  }
  for (const suffix of [' actions', ' more']) {
    if (text.endsWith(suffix)) return text.slice(0, -suffix.length) + (lookup(suffix) ?? suffix)
  }
  return text
}
export const defaultLanguages = [{ id: 'en', title: 'English' }]

let currentLocale = 'en'
let currentResources: Record<string, string> = {}
export function setCurrentLanguage(locale: string, resources: Record<string, string> = {}) {
  currentLocale = locale
  currentResources = resources
}
export function currentText(text: string) {
  return translate(currentLocale, text, currentResources)
}
