import terms from '../languages/zh-CN.json' with { type: 'json' }
import { parser } from '@lezer/javascript'
import { randomBytes } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { check } from '@studio/sdk/server'

export const eligible = (path) =>
  /\.(?:txt|md|mdx|markdown|json|csv|tsv|jsx|tsx|log)$/i.test(path) &&
  !/(?:^|\/)(?:studio|canvas|\.studio-board|package(?:-lock)?|tsconfig|plugin)\.json$/i.test(
    path,
  )
const passwordTerms = terms.passwordTerms.join('|')
const keyTerms = terms.keyTerms.join('|')
const marker = '(?:privacy|' + terms.reference + ')'
const reference = new RegExp(String.raw`⟦${marker}:([\p{L}\d_-]{1,20}):([a-f0-9]{32})⟧`, 'gu')
const wholeReference = new RegExp('^' + reference.source + '$', 'u')
export const fieldReferences = (text) => text.matchAll(reference)
export const hasFields = (text) =>
  typeof text === 'string' &&
  (text.includes('⟦privacy:') || text.includes('⟦' + terms.reference + ':'))
export const defaults = {
  idleMinutes: 30,
  aiEnabled: false,
  save: true,
  import: true,
  words: '',
  patterns: '',
  provider: '',
  model: '',
  endpoint: '',
  visionEndpoint: '',
  prompt: '',
  documentModel: '',
  documentPrompt: '',
  visionModel: '',
  visionPrompt: '',
}
export const validLabel = (label) =>
  typeof label === 'string' && /^[\p{L}\d_-]{1,20}$/u.test(label)
export function validateRules(input) {
  const out = {}
  for (const [key, initial] of Object.entries(defaults)) {
    const v = input[key] ?? initial
    check(
      typeof v === typeof initial &&
        (typeof v !== 'string' ||
          (v.length <= (key === 'words' ? 8000 : 2000) && !v.includes('\0'))),
      'Invalid or oversized privacy settings',
    )
    out[key] = v
  }
  check(
    Number.isSafeInteger(out.idleMinutes) &&
      out.idleMinutes >= 0 &&
      Number.isSafeInteger(Date.now() + out.idleMinutes * 60000),
    'Enter a nonnegative whole number of minutes',
  )
  const list = input.regexRules ?? [...presetRules, ...rules(out.patterns)]
  check(Array.isArray(list) && list.length <= 110, 'Maximum 110 regular expressions')
  out.regexRules = list.map((row, index) => {
    const { label, value } = row || {}
    const prefix = 'Rule ' + (index + 1) + ': '
    check(
      validLabel(label),
      prefix + 'Invalid identifier',
    )
    check(
      typeof value === 'string' && value.trim() && value.length <= 256 && !/[\0\r\n]/.test(value),
      prefix + 'Enter a regular expression of 1–256 characters',
    )
    try {
      if (new RegExp(value, 'u').test('')) throw Error()
    } catch {
      throw Error(prefix + 'Invalid expression or empty match')
    }
    return { label, value }
  })
  out.patterns = ''
  rules(out.words)
  return out
}
function rules(raw = '') {
  const list = raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  check(list.length <= 100, 'Up to 100 rules per category')
  return list.map((s) => {
    const i = s.indexOf('::'),
      label = i < 0 ? 'Custom' : s.slice(0, i),
      value = i < 0 ? s : s.slice(i + 2)
    check(/^[\p{L}\d_-]{1,20}$/u.test(label) && value && value.length <= 256, 'Use label::content')
    return { label, value }
  })
}
const builtins = [
  [
    'Password',
    new RegExp(
      String.raw`(?:${passwordTerms}|password|passwd)["']?\s*[:：=]\s*(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s,;，；"'\]}]+))`,
      'gi',
    ),
    true,
  ],
  [
    'Key',
    new RegExp(
      String.raw`(?:${keyTerms}|secret|api[_ -]?key|(?:access[_ -]?)?token)["']?\s*[:：=]\s*(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s,;，；"'\]}]+))`,
      'gi',
    ),
    true,
  ],
  ['Email', /[\w.+-]{1,128}@[\w.-]{1,200}\.[a-z]{2,24}/gi, false, '@'],
  ['ID', /(?<!\d)\d{17}[\dXx](?!\d)/g],
  ['Phone', /(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)|(?<!\d)0\d{2,3}[- ]\d{7,8}(?!\d)/g],
  ['Key', /(?:sk-|ghp_|github_pat_|xox[baprs]-)[A-Za-z0-9_-]{10,}|Bearer\s+[\w./+=-]{8,}/gi],
  ['Account', /(?<!\d)\d{16,19}(?!\d)/g],
]
export const presetRules = builtins.map(([label, re]) => ({ label, value: re.source }))
export function configuredRules(settings) {
  return settings.regexRules ?? [...presetRules, ...rules(settings.patterns)]
}
function scan(text, settings, extra = []) {
  if (!text) return []
  const hits = []
  function add(start, end, label) {
    if (end <= start) return
    check(hits.length < 20000, 'Too many matches. Process smaller sections.')
    hits.push({ start, end, label })
  }
  const custom = []
  for (const rule of configuredRules(settings)) {
    const preset = builtins.find(([, re]) => re.source === rule.value)
    if (!preset) {
      custom.push(rule)
      continue
    }
    const [, re, credentials, required] = preset
    // These built-in patterns require the literal. Custom rules always run.
    if (required && !text.includes(required)) continue
    for (const m of text.matchAll(re)) {
      const value = credentials ? (m[1] ?? m[2] ?? m[3]) : m[0]
      const start = m.index + m[0].lastIndexOf(value)
      add(start, start + value.length, rule.label)
    }
  }
  for (const { label, value } of [...rules(settings.words), ...extra]) {
    check(
      typeof value === 'string' &&
        value.length > 0 &&
        value.length <= 512 &&
        /^[\p{L}\d_-]{1,20}$/u.test(label),
      'Invalid candidate',
    )
    for (let i = text.indexOf(value); i >= 0; i = text.indexOf(value, i + value.length))
      add(i, i + value.length, label)
  }
  if (custom.length) {
    let ranges
    try {
      ranges = runInNewContext(
        `const found=[];for(const {label,value} of custom)for(const m of text.matchAll(new RegExp(value,'gu'))){if(!m[0]||found.length>=20000)throw Error();found.push([m.index,m.index+m[0].length,label])}found`,
        { custom, text },
        { timeout: 100 },
      )
    } catch {
      throw Error('Regular expression timed out or matched empty text. Stopped.')
    }
    for (const r of ranges) add(...r)
  }
  const merged = []
  for (const hit of hits.sort((a, b) => a.start - b.start || b.end - a.end)) {
    const last = merged.at(-1)
    if (last && hit.start < last.end) last.end = Math.max(last.end, hit.end)
    else merged.push(hit)
  }
  return merged
}
// Preserve UTF-16 offsets until the selection has been applied.
export function maskSensitiveText(text, settings, preserveLines=false) {
  const chars = text.split('')
  for (const { start, end } of scan(text, settings)) chars.fill('█', start, end)
  for (const hit of fieldReferences(text)) chars.fill('█', hit.index, hit.index + hit[0].length)
  if (preserveLines) for (const hit of text.matchAll(/[\r\n]/g)) chars[hit.index]=hit[0]
  const masked = chars.join('')
  check(!hasFields(masked), 'Keep existing redaction references intact')
  return masked
}
export function transform(text, settings, put, extra = []) {
  let cursor = 0,
    result = ''
  function part(end) {
    const source = text.slice(cursor, end)
    let offset = 0
    for (const { start, end: stop, label } of scan(source, settings, extra)) {
      result += source.slice(offset, start) + put(label, source.slice(start, stop))
      offset = stop
    }
    result += source.slice(offset)
  }
  for (const ref of text.matchAll(reference)) {
    part(ref.index)
    result += ref[0]
    cursor = ref.index + ref[0].length
  }
  part(text.length)
  return result
}
const passwordKey = new RegExp(passwordTerms + '|pass', 'i')
const credential = new RegExp(
  String.raw`^(${passwordTerms}|${keyTerms}|password|passwd|secret|api[_ -]?key|(?:(?:access|refresh)[_ -]?)?token|authorization|cookie)$`,
  'i',
)
function processFields(path, text, options, put, extra) {
  return stringValues(path, text, (value, key) => {
    if (value && credential.test(key?.trim()) && !wholeReference.test(value)) {
      check(!hasFields(value), 'Replace the entire credential field')
      return put(passwordKey.test(key) ? 'Password' : 'Key', value)
    }
    return transform(value, options, put, extra)
  })
}
export function modelText(text, settings = {}, path = '') {
  const masked = processFields(path, text, settings, (label) => '[' + label + ']')
  return transform(masked, settings, (label) => '[' + label + ']').replace(reference, '[$1]')
}
function stringValues(path, text, apply) {
  if (/\.[jt]sx$/i.test(path)) {
    const tree = parser.configure({ dialect: /\.tsx$/i.test(path) ? 'jsx ts' : 'jsx' }).parse(text)
    let start = 0,
      result = ''
    tree.iterate({
      enter(node) {
        check(!node.type.isError, 'Cannot safely process invalid JSX')
        if (node.name !== 'JSXText') return
        result +=
          text.slice(start, node.from) + apply(text.slice(node.from, node.to), undefined, node.from)
        start = node.to
      },
    })
    return result + text.slice(start)
  }
  if (/\.[ct]sv$/i.test(path)) {
    const cell = /\.csv$/i.test(path)
      ? /("(?:[^"]|"")*"|[^",\r\n]*)(,|\r\n?|\n|$)/y
      : /("(?:[^"]|"")*"|[^"\t\r\n]*)(\t|\r\n?|\n|$)/y
    const headers = []
    let column = 0,
      first = true,
      result = ''
    while (cell.lastIndex < text.length) {
      const m = cell.exec(text)
      check(m && m[0], 'Cannot safely process malformed table quotes')
      const [, raw, separator] = m,
        quoted = raw.startsWith('"'),
        value = quoted ? raw.slice(1, -1).replaceAll('""', '"') : raw
      const next = apply(value, first ? undefined : headers[column], m.index + Number(quoted))
      if (first) headers.push(value)
      result += (quoted ? '"' + next.replaceAll('"', '""') + '"' : next) + separator
      column++
      if (/[\r\n]/.test(separator)) {
        first = false
        column = 0
      }
    }
    return result
  }
  if (!/\.json$/i.test(path)) return apply(text, undefined, 0)
  try {
    JSON.parse(text)
  } catch {
    throw Error('Cannot safely process invalid JSON')
  }
  let key = ''
  return text.replace(/"(?:[^"\\]|\\.)*"/g, (literal, offset) => {
    const value = JSON.parse(literal)
    if (/^\s*:/.test(text.slice(offset + literal.length))) {
      key = value
      return literal
    }
    const next = apply(value, key, offset + 1)
    return next === value ? literal : JSON.stringify(next)
  })
}
// Editors report UTF-16 offsets with LF line endings. Preserve the original disk representation.
export function fieldSelection(path, text, range, reveal = false) {
  const { start, end } = range || {}
  const normalized = text.replace(/\r\n?/g, '\n')
  check(
    Number.isSafeInteger(start) &&
      Number.isSafeInteger(end) &&
      start >= 0 &&
      start < end &&
      end <= normalized.length,
    'Select text',
  )
  const offset = (n) => {
    let pos = 0
    for (let i = 0; i < n; i++, pos++) if (text[pos] === '\r' && text[pos + 1] === '\n') pos++
    check(!/[\uD800-\uDBFF]/.test(text[pos - 1] || ''), 'Select whole characters')
    return pos
  }
  let from = offset(start),
    to = offset(end)
  let count = 0
  for (const m of text.matchAll(reference)) {
    const stop = m.index + m[0].length
    if (stop <= from || m.index >= to) continue
    if (reveal) {
      count++
      from = Math.min(from, m.index)
      to = Math.max(to, stop)
    } else check(from <= m.index && to >= stop, 'Keep existing redaction references intact')
  }
  let valid = false
  stringValues(path, text, (value, _, at) => {
    if (from >= at && to <= at + value.length && text.slice(at, to) === value.slice(0, to - at))
      valid = true
    return value
  })
  check(valid, 'Select within a single text value without crossing structure or escape sequences')
  return { from, to, count }
}
export function fieldStore(db) {
  const get = db.prepare('SELECT value FROM secrets WHERE id=? AND kind=?')
  const insert = db.prepare('INSERT INTO secrets(id,kind,value) VALUES(?,?,?)')
  function settings() {
    return validateRules(JSON.parse(get.get('preferences', 'config')?.value || '{}'))
  }
  function configure(input) {
    const clean = validateRules(input)
    db.prepare(
      "INSERT OR REPLACE INTO secrets(id,kind,value) VALUES('preferences','config',?)",
    ).run(JSON.stringify(clean))
    return clean
  }
  function labels() {
    const { regexRules, words } = settings()
    const recent = JSON.parse(get.get('selectionLabels', 'config')?.value || '[]')
    const common = [...new Set([...regexRules, ...rules(words)].map(row => row.label))]
    return { recent, common }
  }
  const updateLabel = db.transaction((label, remove) => {
    check(validLabel(label), 'Invalid identifier')
    const recent = labels().recent.filter(item => item !== label)
    if (!remove) recent.unshift(label)
    db.prepare("INSERT OR REPLACE INTO secrets(id,kind,value) VALUES('selectionLabels','config',?)")
      .run(JSON.stringify(recent.slice(0, 10)))
    return labels().recent
  })
  function visit(path, text, options, put, extra, selection) {
    if (!selection) return processFields(path, text, options, put, extra)
    return (
      text.slice(0, selection.from) +
      (selection.label
        ? put(selection.label, text.slice(selection.from, selection.to))
        : transform(text.slice(selection.from, selection.to), options, put, extra)) +
      text.slice(selection.to)
    )
  }
  function candidates(path, text, extra, selection) {
    const matches = []
    visit(
      path,
      text,
      settings(),
      (label, value) => {
        check(matches.length < 20000, 'Too many sensitive fields')
        matches.push({ label, value })
        return value
      },
      extra,
      selection,
    )
    return matches
  }
  function protect(path, text, extra = [], selection, excluded) {
    check(eligible(path), 'This file does not support field redaction')
    const options = settings()
    let count = 0,
      index = 0
    function put(kind, value) {
      if (excluded?.has(index++)) return value
      check(++count <= 20000, 'Too many sensitive fields')
      const id = randomBytes(16).toString('hex')
      insert.run(id, kind, value)
      if (selection?.label) check(get.get(id, kind)?.value === value, 'Ciphertext verification failed. Original retained.')
      return '⟦privacy:' + kind + ':' + id + '⟧'
    }
    return db.transaction(() => {
      if (hasFields(text)) {
        const rest = text.replace(reference, (_, kind, id) => {
          check(get.get(id, kind), 'Unknown reference or wrong vault')
          return ''
        })
        check(!hasFields(rest), 'Invalid privacy reference')
      }
      const output = visit(path, text, options, put, extra, selection)
      if (selection) stringValues(path, output, (value) => value)
      return { text: output, count }
    })()
  }
  function reveal(path, text, selected = false) {
    check(eligible(path), 'Restoration unsupported for this file')
    const restore = (value) =>
      value.replace(reference, (_, kind, id) => {
        const row = get.get(id, kind)
        check(row, 'Unknown reference or wrong vault')
        return row.value
      })
    return selected ? restore(text) : stringValues(path, text, restore)
  }
  return { labels, updateLabel, settings, configure, protect, reveal, candidates }
}
export function localMatches(text, settings = {}, path = '') {
  const hits = new Map()
  processFields(path, text, settings, (category, value) => {
    hits.set(value, { category, text: value })
    return ''
  })
  return [...hits.values()]
}

// A preview is never parsed as a complete document or committed to the vault.
// Rescan the entire loaded prefix so a match may span two successive requests.
export function previewText(path, prefix, settings) {
  let redacted = false
  const mask = (label) => {
    redacted = true
    return '[' + label + ']'
  }
  let text = prefix
  if (/\.[ct]sv$/i.test(path)) {
    // Keep complete records, including quoted multi-line fields and their header.
    let quoted = false,
      end = 0
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '"') quoted = !quoted
      if (!quoted && /[\r\n]/.test(text[i])) end = i + 1
    }
    check(end > 0, 'No complete records in this section')
    text = processFields(path, text.slice(0, end), settings, mask)
  } else if (/\.json$/i.test(path)) {
    // Decode closed string tokens only. The enclosing object can be incomplete.
    let key = ''
    text = text.replace(/"(?:[^"\\]|\\.)*(?:"|\\?$)/g, (literal, offset) => {
      if (!literal.endsWith('"') || literal.length === 1) return '[…]'
      let value
      try {
        value = JSON.parse(literal)
      } catch {
        throw Error('Cannot safely process a JSON fragment')
      }
      if (/^\s*:/.test(text.slice(offset + literal.length))) {
        key = value
        return literal
      }
      const next = credential.test(key.trim())
        ? mask('Credentials')
        : transform(value, settings, mask)
      return next === value ? literal : JSON.stringify(next)
    })
  }
  const masked = transform(text, settings, mask).replace(reference, (_, kind) => mask(kind))
  // Withhold the unfinished tail, including possible split words and references.
  let end = Math.max(0, masked.length - 1024)
  const line = masked.lastIndexOf('\n', end)
  if (line >= end - 2048 && line >= 0) end = line + 1
  if (/[\uD800-\uDBFF]/.test(masked[end - 1] || '')) end--
  return { text: masked.slice(0, end), redacted }
}

// Only plain text with built-in rules can be validated in independent records.
// Fail closed at boundaries where a credential could continue after whitespace.
export function rangeGuard(path, settings) {
  if (!eligible(path)) return () => true
  function verify() {
    const config=settings()
    check(!/\.(?:json|[ct]sv|[jt]sx)$/i.test(path) && !config.words &&
      JSON.stringify(configuredRules(config))===JSON.stringify(presetRules),'RANGE_FILTER_LIMIT')
  }
  verify()
  let pending=''
  return (chunk,final)=>{
    if(final) verify()
    const input=pending+chunk
    const split=final ? input.length : Math.max(input.lastIndexOf('\n'),input.lastIndexOf('\r'))+1
    pending=input.slice(split)
    check(pending.length<=1024*1024,'RANGE_FILTER_LIMIT')
    const text=input.slice(0,split)
    if(!text) return true
    return !hasFields(text) && !/Bearer\s*$/i.test(text) && !scan(text+(final?'':':probe'),{}).length
  }
}
