import fs from 'node:fs'
const match = (path) => /\.(?:mdx?|txt|json)$/i.test(path)
const mask = (text) =>
  text.replace(/\{(?:email|phone|secret):[^}\r\n]+\}|[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[private]')
export function activate() {
  return {
    filters: [
      {
        slot: 'file.guard',
        match: () => true,
        apply(path, guard, header) {
          if (header?.stat?.isFile() && header.prefix(17).toString().startsWith('STUDIO-ENCRYPTED'))
            throw Error('Protected content unavailable')
          return guard
        },
      },
      {
        slot: 'file.afterRead',
        match,
        apply(path, value) {
          const text = mask(value.text)
          return text === value.text
            ? value
            : { ...value, text, protectedFields: true, editableText: false }
        },
      },
      ...['file.beforeImport', 'file.beforeWrite'].map((slot) => ({
        slot,
        match,
        apply(path, value) {
          if (mask(value) !== value) throw Error('Protected write')
          if (fs.existsSync(path) && fs.statSync(path).isFile()) {
            const current = fs.readFileSync(path, 'utf8')
            if (mask(current) !== current) throw Error('Protected write')
          }
          return value
        },
      })),
      {
        slot: 'file.beforeExport',
        match,
        apply(path, bytes) {
          const text = bytes.toString()
          if (mask(text) !== text) throw Error('Protected export')
          return bytes
        },
      },
    ],
  }
}
