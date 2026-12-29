import en from './en.json'
import zh from './zh-CN.json'
import de from './de.json'
import ja from './ja.json'
import ko from './ko.json'

export type Label = keyof typeof en
const packs = new Map<string, typeof en>([['zh-CN', zh], ['de', de], ['ja', ja], ['ko', ko]])

export function messages(locale: string) {
  const pack = packs.get(locale)
  return (key: Label) => pack?.[key] ?? en[key]
}
