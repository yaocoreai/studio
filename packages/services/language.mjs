import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import fs from 'node:fs'
import { join } from 'node:path'
import { atomic, exists, json, userStudioHome } from './files.mjs'
import { check } from '../contracts/index.mjs'
import messages from '../sdk/messages.mjs'

export const validLanguage = (value) =>
  typeof value === 'string' &&
  value.length <= 64 &&
  /^[a-zA-Z]{2,8}([_-][a-zA-Z0-9]{1,8})*$/.test(value)

export function matchSystemLanguage(tag) {
  if (typeof tag !== 'string') return 'en'
  try {
    const locale = new Intl.Locale(tag.split(/[.@]/)[0].replaceAll('_', '-'))
    if (locale.language === 'zh') return locale.maximize().script === 'Hans' ? 'zh-CN' : 'en'
    return ['ja', 'ko', 'de'].includes(locale.language) ? locale.language : 'en'
  } catch {
    return 'en'
  }
}

// Finder launches can lack LANG. Read only the first preferred language, once per startup.
function detectLanguage() {
  if (process.platform === 'darwin') {
    const file = join(homedir(), 'Library/Preferences/.GlobalPreferences.plist')
    try {
      if (exists(file))
        return matchSystemLanguage(
          execFileSync(
            '/usr/bin/plutil',
            ['-extract', 'AppleLanguages.0', 'raw', '-o', '-', file],
            { encoding: 'utf8', timeout: 1000, stdio: ['ignore', 'pipe', 'ignore'] },
          ).trim(),
        )
    } catch {
      // Fall back to the process locale if macOS preferences are unavailable.
    }
  }
  try {
    return matchSystemLanguage(
      process.env.LC_ALL ||
        process.env.LC_MESSAGES ||
        process.env.LANG ||
        Intl.DateTimeFormat().resolvedOptions().locale,
    )
  } catch {
    return 'en'
  }
}

let detected
export function languageSettings(preference = savedLanguage()) {
  const systemLanguage = (detected ??= detectLanguage())
  return {
    language: preference === 'system' ? systemLanguage : preference,
    languagePreference: preference,
    systemLanguage,
  }
}

export function userLanguage() {
  return languageSettings().language
}

function savedLanguage() {
  const home = userStudioHome()
  if (!exists(home) || !fs.lstatSync(home).isDirectory()) return 'system'
  const value = json(join(home, 'config.json'), {}).language
  return validLanguage(value) ? value : 'system'
}

export function saveLanguage(language) {
  check(validLanguage(language), 'Invalid setting option')
  const home = userStudioHome()
  check(!exists(home) || fs.lstatSync(home).isDirectory(), 'Environment directory cannot be a link')
  const path = join(home, 'config.json')
  atomic(path, { ...json(path, {}), language })
}

// A local folder may save the language before the first global sync.
// Only use packaged resources for terminal output, never folder-supplied instructions.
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
