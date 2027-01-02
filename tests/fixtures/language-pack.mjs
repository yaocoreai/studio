import fs from 'node:fs'

export function languagePack(locale) {
  const file = new URL(`../../languages/${locale}/package.json`, import.meta.url)
  return JSON.parse(fs.readFileSync(file, 'utf8')).studio.contributes.slots[0]
}
