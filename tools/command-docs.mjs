import fs from 'node:fs'
import { commandIndex } from '../packages/cli/commands.mjs'

const check = process.argv.includes('--check')
function publish(path, text) {
  if (fs.existsSync(path) && fs.readFileSync(path, 'utf8') === text) return
  if (check) throw Error('Outdated ' + path + '. Run npm run docs')
  fs.writeFileSync(path, text)
}
const block = ['```text', commandIndex(), '```'].join('\n')
for (const lang of ['en', 'zh-CN']) {
  const heading = lang === 'en' ? '## Command reference' : '## \u547d\u4ee4\u5165\u53e3'
  const commands = heading + '\n\n' + block
  const file = 'docs/cli.mx/' + lang + '.mdx'
  const page = fs.readFileSync(file, 'utf8')
  const pattern = /^## (?:Command reference|\u547d\u4ee4\u5165\u53e3)\n\n```text\n[\s\S]*?\n```/m
  if (!pattern.test(page)) throw Error('Missing command index in ' + file)
  publish(
    file,
    page.replace(pattern, () => commands),
  )
  const read = (topic) => fs.readFileSync('docs/' + topic + '.mx/' + lang + '.mdx', 'utf8').trim()
  for (const name of lang === 'en' ? ['development.md', 'kit.md'] : ['development.zh.md']) {
    const output = name === 'kit.md' ? 'packages/cli/kit.md' : 'packages/cli/guides/' + name
    const template = fs.readFileSync('tools/manuals/' + name, 'utf8')
    const text = template
      .replaceAll('<!-- commands -->', () => commands)
      .replace('<!-- philosophy -->', () =>
        read('philosophy')
          .replace(/^# /, '## ')
          .replace(/\n\n\[.*?\]\(.*?\)\n/, '\n'),
      )
      .replace(/^<!-- include ([a-z-]+) \| (.+) -->$/gm, (_, topic, title) => {
        const sections = read(topic)
          .split(/(?=^## )/m)
          .filter((section) => section.split('\n')[0] === '## ' + title)
        if (sections.length !== 1)
          throw Error('Missing or ambiguous section ' + topic + ' / ' + title)
        return sections[0]
          .split('\n')
          .filter((line) => !line.includes('](../philosophy.mx/'))
          .join('\n')
          .trim()
      })
    publish(output, text)
  }
}
