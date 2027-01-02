import sourcePaths from '../../presets/sources.json' with { type: 'json' }
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, globSync } from 'node:fs'
import { dirname, join } from 'node:path'

test('Bundled extensions delegate overlay primitives and positioning to @studio/ui', () => {
  const forbidden = [
    /\.contentWindow\b|\b(?:parent|top)\.postMessage\s*\(|\bnew MessageChannel\s*\(/,
    /['"]shell\.prompt['"]|['"]prompt\.reply\./,
    /(?:from\s*|import\s*\(\s*)['"](?:@radix-ui\/|radix-ui['"]|vaul['"]|sonner['"])/,
    /<(?:dialog\b|(?:AlertDialog|Dialog|Toast|Popover)\.Portal\b)|role=['"](?:dialog|alertdialog)['"]/,
    /\bwindow\.(?:alert|prompt|confirm)\s*\(/,
    /position:\s*['"]?fixed\b|className=['"](?:[^'"]*\s)?fixed(?:\s|['"])/,
  ]
  assert.doesNotMatch(readFileSync('packages/ui/global-prompt.tsx', 'utf8'), /commandBridge|shell\.prompt|prompt\.reply/)
  for (const name of JSON.parse(readFileSync('presets/default.json', 'utf8'))) {
    const root = sourcePaths[name] ?? join('plugins', name)
    const dir = dirname(join(root, JSON.parse(readFileSync(join(root, 'package.json'))).studio.entry ?? 'src/index.ts'))
    for (const file of globSync('**/*', { cwd: dir, exclude: ['node_modules', 'build', 'dist'] })) {
      if (!/\.(?:[jt]sx?|css)$/.test(file)) continue
      const source = readFileSync(join(dir, file), 'utf8')
      for (const rule of forbidden) assert.doesNotMatch(source, rule, join(dir, file))
    }
  }
})

test('Default extension controls, context menus and feedback use the public UI kit', async () => {
  const { default: ts } = await import('typescript')
  const controls = new Set([
    'button',
    'input',
    'textarea',
    'select',
    'datalist',
    'option',
    'optgroup',
    'details',
    'summary',
    'dialog',
    'meter',
    'progress',
  ])
  const roles = new Set([
    'alert',
    'status',
    'tooltip',
    'button',
    'checkbox',
    'radio',
    'switch',
    'menu',
    'menuitem',
    'combobox',
    'textbox',
    'listbox',
    'option',
    'slider',
    'alertdialog',
    'dialog',
  ])
  const problems = []
  for (const name of JSON.parse(readFileSync('presets/default.json', 'utf8'))) {
    const root = sourcePaths[name] ?? join('plugins', name)
    const dir = dirname(join(root, JSON.parse(readFileSync(join(root, 'package.json'))).studio.entry ?? 'src/index.ts'))
    for (const file of globSync('**/*', { cwd: dir, exclude: ['node_modules', 'build', 'dist'] })) {
      if (!/\.[jt]sx?$/.test(file)) continue
      const path = join(dir, file)
      const source = ts.createSourceFile(
        path,
        readFileSync(path, 'utf8'),
        ts.ScriptTarget.Latest,
        true,
      )
      const report = (node, reason) => {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
        problems.push(path + ':' + (line + 1) + ' ' + reason)
      }
      function check(node) {
        if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
          const tag = node.tagName.getText(source)
          if (controls.has(tag)) report(node, tag)
          for (const attr of node.attributes.properties) {
            if (!ts.isJsxAttribute(attr)) continue
            const key = attr.name.getText(source)
            if (key === 'onContextMenu') report(attr, 'use MoreMenu context')
            if (key === 'title' && tag !== 'iframe' && (/^[a-z]/.test(tag) || tag === 'Button'))
              report(attr, 'use ActionTooltip or tooltip')
            if (key === 'role' && /^[a-z]/.test(tag)) {
              const value = attr.initializer
              if (value && ts.isStringLiteral(value) && roles.has(value.text))
                report(attr, value.text)
              if (
                value &&
                ts.isJsxExpression(value) &&
                /['"](?:alert|status)['"]/.test(value.getText(source))
              )
                report(attr, 'use InlineMessage')
            }
          }
        }
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === 'createElement' &&
          node.arguments.length &&
          ts.isStringLiteral(node.arguments[0]) &&
          (controls.has(node.arguments[0].text) ||
            (node.arguments[0].text === 'a' && node.expression.expression.getText(source) === 'document'))
        )
          report(node, 'use public UI controls or file actions')
        ts.forEachChild(node, check)
      }
      check(source)
    }
  }
  assert.deepEqual(problems, [])
})
