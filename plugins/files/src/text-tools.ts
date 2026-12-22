// Keep numeric literals, escaped strings and duplicate keys byte-for-byte.
export function prettyJSON(text: string) {
  JSON.parse(text)
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  let depth = 0,
    previous = '',
    size = 0
  const output: string[] = []
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g)) {
    const closing = token === ']' || token === '}'
    const opening = previous === '[' || previous === '{'
    if (closing) depth--
    if (depth > 256) throw RangeError()
    const space =
      closing && opening
        ? ''
        : closing || opening || previous === ','
          ? eol + '  '.repeat(depth)
          : previous === ':'
            ? ' '
            : ''
    size += space.length + token.length
    if (size > 4194304) throw RangeError()
    output.push(space, token)
    if (token === '[' || token === '{') depth++
    previous = token
  }
  return output.join('') + (text.endsWith('\n') ? eol : '')
}

export function reference(path: string, text: string, start: number, end: number) {
  const normalized = text.replace(/\r\n?/g, '\n')
  const point = (offset: number) => {
    const before = normalized.slice(0, offset)
    return before.split('\n').length + ':' + (offset - before.lastIndexOf('\n'))
  }
  return path + ':' + point(start) + (start === end ? '' : '-' + point(end))
}
