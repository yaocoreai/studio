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
  // Only the CLI guides ship in every runtime. Embed the reviewed example files
  // explicitly so local builds, installed dependencies and unrelated files stay out.
  const chinese = lang === 'zh-CN'
  const tutorial = read('custom-formats')
  const install = tutorial.indexOf('studio extension build ./format-reader')
  if (install < 0) throw Error('Missing custom format installation steps')
  const setup = [
    'package.json', 'format-reader/package.json', 'format-reader/index.tsx', 'format-reader/languages/messages.json',
    'Pack.xxx', 'Trip.xxx/index.json', 'Trip.xxx/body.txt',
  ].map(path => {
    const source = fs.readFileSync('examples/custom-formats/' + path, 'utf8')
    if (!source.endsWith('\n') || /^STUDIO_FILE$/m.test(source))
      throw Error('Invalid example boundary in ' + path)
    return "cat > " + path + " <<'STUDIO_FILE'\n" + source + 'STUDIO_FILE'
  })
  const offline = [
    tutorial.split('\n')[0],
    '',
    chinese
      ? '\u7528\u540c\u4e00\u4e2a .xxx \u540e\u7f00\u5b66\u4e60\u6587\u4ef6\u548c\u76ee\u5f55\u7684\u89e3\u6790、\u7f16\u8f91、\u4fdd\u5b58\u4e0e\u7248\u672c\u51b2\u7a81\u5904\u7406。\u4e0b\u65b9\u5305\u542b\u5b8c\u6574\u793a\u4f8b。\u5df2\u6709\u9879\u76ee\u8bf7\u6309\u9700\u590d\u7528\u4ee3\u7801，\u4fdd\u7559\u539f\u6709\u6e05\u5355\u4e0e\u6570\u636e。'
      : 'Use the same .xxx suffix for a file and a directory. Learn to parse, edit, save and handle revision conflicts. Adapt the complete example below without replacing existing project manifests or data.',
    '',
    tutorial.split('\n\n').filter(p => p.includes('studio extension toolchain --dry-run') || p.includes('node --version')).join('\n\n'),
    '',
    chinese
      ? '\u5728 macOS \u6216 Linux \u7ec8\u7aef\u521b\u5efa\u4e34\u65f6\u7ec3\u4e60\u76ee\u5f55。\u5148\u5ba1\u6838\u6e90\u7801，\u518d\u6784\u5efa。'
      : 'Create a temporary lab in a macOS or Linux terminal and review the source before building.',
    '',
    '```sh',
    'LAB=$(mktemp -d) && (',
    'set -eC',
    'mkdir -p "$LAB/lab/format-reader/languages" "$LAB/lab/Trip.xxx"',
    'cd "$LAB/lab"',
    ...setup,
    ') && cd "$LAB/lab"',
    '```',
    '',
    chinese
      ? '\u4ec5\u5728\u521b\u5efa\u6210\u529f\u5e76\u8fdb\u5165\u65b0 lab \u76ee\u5f55\u540e\u7ee7\u7eed。\u540e\u7eed\u547d\u4ee4\u5747\u5728\u6b64\u76ee\u5f55\u6267\u884c。'
      : 'Continue only after setup succeeds and you enter the new lab directory. Run the remaining commands there.',
    '',
    '```sh',
    tutorial.slice(install)
      .split('\n')
      .filter(line => !line.includes('](../../tests/independent/'))
      .join('\n')
      .replace(/\[([^\]]+)\]\(\.\.\/plugin-development\.mx\/[^)]+\)/g, '$1 (`studio extension skill studio/development.md`)')
      .replace(/\[([^\]]+)\]\(\.\.\/[^)]+\)/g, '$1'),
  ].join('\n')
  publish('packages/cli/guides/custom-formats' + (chinese ? '.zh' : '') + '.md', offline + '\n')
}
