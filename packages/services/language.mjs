import fs from 'node:fs'
import { join } from 'node:path'
import { atomic, exists, json, userStudioHome } from './files.mjs'
import { check } from '../contracts/index.mjs'
import messages from '../sdk/messages.mjs'

export const validLanguage = (value) =>
  typeof value === 'string' &&
  value.length <= 64 &&
  /^[a-zA-Z]{2,8}([_-][a-zA-Z0-9]{1,8})*$/.test(value)

export function userLanguage() {
  const home = userStudioHome()
  if (!exists(home) || !fs.lstatSync(home).isDirectory()) return 'en'
  const value = json(join(home, 'config.json'), {}).language
  return validLanguage(value) ? value : 'en'
}

export function saveLanguage(language) {
  check(validLanguage(language), 'Invalid setting option')
  const home = userStudioHome()
  check(!exists(home) || fs.lstatSync(home).isDirectory(), 'Environment directory cannot be a link')
  const path = join(home, 'config.json')
  atomic(path, { ...json(path, {}), language })
}

// A local workspace may save the language before the first global sync.
export function languagePreferenceFile(home) {
  const prefs = json(join(home, 'config.json'))
  return Object.keys(prefs).length === 1 && validLanguage(prefs.language)
}

// Only use packaged resources for terminal output, never workspace-supplied instructions.
const bundled = new Map()
export function cliText(text, locale = userLanguage()) {
  if (locale === 'zh-CN') {
    if (!bundled.has(locale))
      bundled.set(
        locale,
        JSON.parse(
          fs.readFileSync(new URL('../../languages/zh-CN/messages.json', import.meta.url), 'utf8'),
        ),
      )
    const labels = bundled.get(locale)
    if (Object.hasOwn(labels, text)) return labels[text]
  }
  if (['ja', 'ko', 'de'].includes(locale)) {
    if (!bundled.has(locale)) {
      const file = new URL(`../../languages/${locale}/plugin.json`, import.meta.url)
      const pack = JSON.parse(fs.readFileSync(file, 'utf8'))
      bundled.set(locale, pack.contributes.slots[0].messages)
    }
    const labels = bundled.get(locale)
    if (Object.hasOwn(labels, text)) return labels[text]
  }
  return Object.hasOwn(messages, text) ? messages[text] : text
}
