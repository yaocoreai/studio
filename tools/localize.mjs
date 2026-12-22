import catalog from '../languages/en/messages.json' with { type: 'json' }
const known = (text) => Object.hasOwn(catalog, text.trim().replace(/\s*\n\s*/g, ' '))
import ts from 'typescript'
import fs from 'node:fs'
import { resolve } from 'node:path'

/** Translate presentation literals at render time, preserving business values and resource names. */
export function localize(root = process.cwd()) {
  return {
    name: 'studio-localize',
    setup(build) {
      build.onLoad({ filter: /\.tsx$/ }, (args) => {
        if (!args.path.startsWith(resolve(root, 'plugins') + '/')) return
        const original = fs.readFileSync(args.path, 'utf8')
        const source = ts.createSourceFile(
          args.path,
          original,
          ts.ScriptTarget.Latest,
          true,
          ts.ScriptKind.TSX,
        )
        const edits = []
        function presentation(node) {
          const parent = node.parent
          if (ts.isJsxExpression(parent)) {
            const attr = parent.parent
            return (
              !ts.isJsxAttribute(attr) ||
              [
                'title',
                'tooltip',
                'label',
                'aria-label',
                'confirm',
                'cancel',
                'description',
                'placeholder',
                'alt',
                'hint',
                'status',
                'readOnlyReason',
                'error',
              ].includes(attr.name.getText(source))
            )
          }
          if (
            (ts.isConditionalExpression(parent) && parent.condition !== node) ||
            (ts.isBinaryExpression(parent) &&
              (parent.operatorToken.kind === ts.SyntaxKind.PlusToken ||
                (parent.right === node &&
                  [
                    ts.SyntaxKind.BarBarToken,
                    ts.SyntaxKind.QuestionQuestionToken,
                    ts.SyntaxKind.AmpersandAmpersandToken,
                  ].includes(parent.operatorToken.kind)))) ||
            ts.isParenthesizedExpression(parent)
          )
            return presentation(parent)
          return (
            ts.isCallExpression(parent) &&
            /(?:^|\.)(notice|confirmAction|setError|fail|showError|setMessage|describe)$/.test(
              parent.expression.getText(source),
            )
          )
        }
        function visit(node) {
          if (
            ts.isJsxExpression(node) &&
            node.expression &&
            ts.isIdentifier(node.expression) &&
            ['error', 'message', 'readOnlyReason', 'status', 'problem'].includes(
              node.expression.text,
            )
          ) {
            const expr = node.expression
            edits.push([expr.getStart(source), expr.end, '__studioText(' + expr.text + ')'])
          }
          if (ts.isJsxText(node) && known(node.text)) {
            const text = node.text.trim()
            if (text)
              edits.push([node.pos, node.end, '{__studioText(' + JSON.stringify(text) + ')}'])
          }
          if (
            ts.isJsxAttribute(node) &&
            [
              'title',
              'tooltip',
              'label',
              'placeholder',
              'aria-label',
              'confirm',
              'cancel',
              'description',
              'alt',
              'hint',
            ].includes(node.name.getText(source)) &&
            node.initializer &&
            ts.isStringLiteral(node.initializer) &&
            known(node.initializer.text)
          ) {
            edits.push([
              node.initializer.getStart(source),
              node.initializer.end,
              '{__studioText(' + JSON.stringify(node.initializer.text) + ')}',
            ])
          }
          if (ts.isStringLiteral(node) && known(node.text)) {
            if (presentation(node))
              edits.push([
                node.getStart(source),
                node.end,
                '__studioText(' + JSON.stringify(node.text) + ')',
              ])
          }
          ts.forEachChild(node, visit)
        }
        visit(source)
        let contents = original
        for (const [start, end, replacement] of edits.sort((a, b) => b[0] - a[0]))
          contents = contents.slice(0, start) + replacement + contents.slice(end)
        return {
          contents: "import {currentText as __studioText} from '@studio/sdk';\n" + contents,
          loader: 'tsx',
          resolveDir: args.path.substring(0, args.path.lastIndexOf('/')),
        }
      })
    },
  }
}
