function check(value, message) {
  if (!value) throw Error(message)
}
// Preserve escapes, query key order and fragments. The selected extension owns the tail.
export function parseResource(uri) {
  const match = typeof uri === 'string' && /^studio:\/\/([a-z][a-z0-9-]{0,62})(?=\/|$)/.exec(uri)
  check(match && !/[\x00-\x1f\x7f]/.test(uri), 'INVALID_URI')
  return { protocol: match[1], uri }
}

export function filePath(uri) {
  check(parseResource(uri).protocol === 'file', 'INVALID_URI')
  parseResourceRange(uri)
  const path = uri.slice('studio://file'.length).split('#')[0]
  check(path.startsWith('/') && !/[?#]/.test(path), 'INVALID_URI')
  if (path === '/') return '/'
  return path
    .split('/')
    .map((part, index) => {
      if (index === 0) return ''
      let value
      try {
        value = decodeURIComponent(part)
      } catch {
        throw Error('INVALID_URI')
      }
      check(value && value !== '.' && value !== '..' && !/[\/\\\0]/.test(value), 'INVALID_URI')
      return value
    })
    .join('/')
}

export function fileUri(path) {
  check(typeof path === 'string' && path.startsWith('/'), 'INVALID_URI')
  let uri
  try {
    uri = 'studio://file' + path.split('/').map(encodeURIComponent).join('/')
  } catch {
    throw Error('INVALID_URI')
  }
  check(filePath(uri) === path, 'INVALID_URI')
  return uri
}

// A fragment is interpreted only by the provider that opts into this grammar.
export function parseResourceRange(uri) {
  const index = uri.indexOf('#')
  if (index < 0) return undefined
  const match = /^L([1-9]\d*)(?:C([1-9]\d*))?(?:-L([1-9]\d*)(?:C([1-9]\d*))?)?$/.exec(
    uri.slice(index + 1),
  )
  check(match && match[0].length === uri.length - index - 1, 'INVALID_URI')
  const [, a, b, c, d] = match
  const startLine = Number(a),
    endLine = Number(c ?? a)
  check(
    match.slice(1).every((n) => !n || Number.isSafeInteger(Number(n))) && endLine >= startLine,
    'INVALID_URI',
  )
  if (!b && !d) return { startLine, endLine }
  check(b && d && (startLine !== endLine || Number(b) <= Number(d)), 'INVALID_URI')
  return { startLine, startColumn: Number(b), endLine, endColumn: Number(d) }
}

export function formatResourceRange(uri, range) {
  const base = uri.split('#')[0]
  const { startLine: a, startColumn: b, endLine: c, endColumn: d } = range
  check(
    [a, c].every(Number.isSafeInteger) &&
      ((b === undefined && d === undefined) || [b, d].every(Number.isSafeInteger)),
    'INVALID_URI',
  )
  const fragment =
    b !== undefined || d !== undefined
      ? 'L' + a + 'C' + b + '-L' + c + 'C' + d
      : 'L' + a + (c === a ? '' : '-L' + c)
  const result = base + '#' + fragment
  parseResourceRange(result)
  return result
}

// Scan complete UTF-16 chunks. The caller keeps CRLF together at chunk boundaries.
export function rangeScanner(range) {
  formatResourceRange('', range)
  let line = 1,
    column = 1,
    offset = 0,
    start,
    end,
    separator = '',
    eol = ''
  const exact = range.startColumn !== undefined
  function feed(text, final = false) {
    if (end !== undefined) return
    let cursor = 0
    const breaks = /\r\n?|\n/g
    for (;;) {
      const match = breaks.exec(text)
      const stop = match?.index ?? text.length
      if (match && !eol) eol = match[0]
      function position(col) {
        const index = cursor + col - column
        if (index > stop) return undefined
        check(index >= cursor && !/[\uDC00-\uDFFF]/.test(text[index] ?? ''), 'INVALID_COLUMN')
        return offset + index
      }
      if (line === range.startLine && start === undefined) start = position(range.startColumn ?? 1)
      if (line === range.endLine) {
        if (exact) end = position(range.endColumn)
        else if (match || final) {
          end = offset + stop
          separator = match?.[0] ?? ''
        }
        if (end !== undefined) break
      }
      if (!match) {
        column += stop - cursor
        break
      }
      cursor = breaks.lastIndex
      line++
      column = 1
    }
    offset += text.length
  }
  return {
    feed,
    get start() {
      return start
    },
    get end() {
      return end
    },
    finish() {
      feed('', true)
      check(start !== undefined && end !== undefined, 'RANGE_OUT_OF_BOUNDS')
      return { start, end, separator, eol: separator || eol || '\n' }
    },
  }
}

function span(text, range) {
  const scanner = rangeScanner(range)
  scanner.feed(text, true)
  return scanner.finish()
}
export function readTextRange(text, range) {
  const { start, end } = span(text, range)
  return text.slice(start, end)
}
export function rangeReplacement(bounds, replacement) {
  check(
    typeof replacement === 'string' && replacement.isWellFormed() && !replacement.includes('\0'),
    'INVALID_TEXT',
  )
  const { separator, eol } = bounds
  let value = replacement.replace(/\r\n?|\n/g, eol)
  if (separator && value && !value.endsWith(eol)) value += separator
  return value
}
export function replaceTextRange(text, range, replacement) {
  const bounds = span(text, range)
  return (
    text.slice(0, bounds.start) +
    rangeReplacement(bounds, replacement) +
    text.slice(bounds.end + bounds.separator.length)
  )
}
