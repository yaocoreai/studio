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

// Only the distribution's static manifests may supply startup and CLI strings.
function distributionLanguages() {
  const sources = new URL('../../presets/sources.json', import.meta.url)
  if (!fs.existsSync(sources)) return []
  const ids = new Set(JSON.parse(fs.readFileSync(new URL('default.json', sources), 'utf8')))
  return Object.entries(JSON.parse(fs.readFileSync(sources,'utf8'))).flatMap(([id, path]) => {
    if (!ids.has(id)) return []
    const file = new URL('../../' + path + '/package.json', import.meta.url)
    if (!fs.existsSync(file)) return []
    const pkg = JSON.parse(fs.readFileSync(file,'utf8'))
    return (pkg.studio?.contributes?.slots ?? []).filter(row => row.slot === 'ui.languages')
  })
}
const trusted = distributionLanguages()
const locales = trusted.map(row => row.id)
export function matchSystemLanguage(tag, available = locales) {
  if (typeof tag !== 'string') return 'en'
  try {
    const locale = new Intl.Locale(tag.split(/[.@]/)[0].replaceAll('_', '-'))
    const byId = new Map(available.map(id => [id.toLowerCase(), id]))
    for (const name of [locale.baseName, ...(locale.script ? [locale.language + '-' + locale.script] : []), locale.language]) {
      const exact = byId.get(name.toLowerCase())
      if (exact) return exact
    }
    const script = locale.maximize().script
    const candidates = available.filter(id => {
      try {
        const other = new Intl.Locale(id)
        return other.language === locale.language && other.maximize().script === script
      } catch { return false }
    })
    return candidates.sort()[0] ?? 'en'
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
        return execFileSync(
            '/usr/bin/plutil',
            ['-extract', 'AppleLanguages.0', 'raw', '-o', '-', file],
            { encoding: 'utf8', timeout: 1000, stdio: ['ignore', 'pipe', 'ignore'] },
          ).trim()
    } catch {
      // Fall back to the process locale if macOS preferences are unavailable.
    }
  }
  try {
    return (
      process.env.LC_ALL ||
        process.env.LC_MESSAGES ||
        process.env.LANG ||
        Intl.DateTimeFormat().resolvedOptions().locale
    )
  } catch {
    return 'en'
  }
}

let detected
export function languageSettings(preference = savedLanguage(), available = locales) {
  const systemLanguage = matchSystemLanguage(detected ??= detectLanguage(), available)
  return {
    language: preference === 'system' ? systemLanguage : preference,
    languagePreference: preference,
    systemLanguage,
  }
}

export function userLanguage(available = locales) {
  return languageSettings(undefined, available).language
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
export function cliText(text, locale = 'en') {
  for (const row of trusted) {
    if (row.id === locale && Object.hasOwn(row.messages, text)) return row.messages[text]
  }
  return Object.hasOwn(messages, text) ? messages[text] : text
}
