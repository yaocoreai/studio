import fs from 'node:fs'
import { commandIndex } from '../packages/cli/commands.mjs'

const block = ['```text', commandIndex(), '```'].join('\n')
for (const name of ['README.md', 'README-zh.md', 'docs/runtime.ai/index.mdx', 'docs/runtime.ai/index-zh.mdx',
  'packages/cli/guides/development.md', 'packages/cli/guides/development.zh.md']) {
  const text = fs.readFileSync(name, 'utf8')
  const heading = /^## (?:Command reference|\u547d\u4ee4\u5165\u53e3)\n(?:\n```text\n[\s\S]*?\n```\n)?/m
  if (!heading.test(text)) throw Error('Missing command heading in ' + name)
  const next = text.replace(heading, line => line.split('\n')[0] + '\n\n' + block + '\n')
  if (next !== text) fs.writeFileSync(name, next)
}
