// Offsets are UTF-16, as in the editor model. Changes arrive in descending order.
let source = ''
let characters = 0,
  bytes = 0
const encoder = new TextEncoder()
function count(value: string, sign: number) {
  for (const char of value) if (!/\s/u.test(char)) characters += sign
  bytes += sign * encoder.encode(value).length
}
self.onmessage = ({ data }) => {
  if (typeof data === 'string') {
    source = data
    characters = bytes = 0
    count(source, 1)
  } else {
    for (const { rangeOffset: start, rangeLength: length, text } of data) {
      const end = start + length
      count(source.slice(start, end), -1)
      count(text, 1)
      source = source.slice(0, start) + text + source.slice(end)
    }
  }
  self.postMessage({ characters, bytes })
}
export {}
