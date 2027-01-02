// Explicit product build input only. Never discover executable UI from a workspace.
import fs from 'node:fs'
import { join, resolve, sep } from 'node:path'
import ts from 'typescript'

export function uiProvider(directory) {
  if (!directory) throw Error('Missing UI provider directory')
  const root = fs.realpathSync(directory)
  const entry = fs.realpathSync(join(root, 'index.tsx'))
  if (!entry.startsWith(root + sep)) throw Error('UI provider outside package')
  const name = resolve('packages/ui/product-provider.tsx')
  const base = resolve('packages/ui/index.tsx')
  const settings = ts.readConfigFile('tsconfig.json', ts.sys.readFile).config
  const { options, fileNames } = ts.parseJsonConfigFileContent(settings, ts.sys, process.cwd())
  const program = ts.createProgram(
    [base, entry, ...fileNames.filter((path) => path.endsWith('.d.ts'))],
    options,
  )
  const checker = program.getTypeChecker()
  const moduleSymbols = (file) =>
    checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(file)))
  const defaults = new Map(moduleSymbols(base).map((s) => [s.name, s]))
  const errors = ts
    .getPreEmitDiagnostics(program)
    .filter((d) => d.category === ts.DiagnosticCategory.Error)
  if (errors.length) throw Error(ts.flattenDiagnosticMessageText(errors[0].messageText, ' '))
  const exports = moduleSymbols(entry).map((symbol) => {
    const target = defaults.get(symbol.name)
    if (!target || !/^[A-Z][A-Za-z0-9]*$/.test(symbol.name))
      throw Error('Unknown UI component ' + symbol.name)
    const expected = checker.getTypeOfSymbolAtLocation(target, program.getSourceFile(base))
    const provided = checker.getTypeOfSymbolAtLocation(symbol, program.getSourceFile(entry))
    if (
      !expected.getCallSignatures().length ||
      !provided.getCallSignatures().length ||
      !checker.isTypeAssignableTo(provided, expected)
    )
      throw Error('Incompatible UI component ' + symbol.name)
    return symbol.name
  })
  if (!exports.length) throw Error('No UI components exported')
  const contents =
    'export * from ' +
    JSON.stringify(base) +
    '; export { ' +
    exports.join(',') +
    ' } from ' +
    JSON.stringify(entry)
  return {
    name: 'studio-product-ui',
    setup(build) {
      build.onResolve({ filter: /^studio:product-ui$/ }, () => ({
        path: name,
        namespace: 'studio-ui',
      }))
      build.onLoad({ filter: /.*/, namespace: 'studio-ui' }, () => ({
        contents,
        loader: 'tsx',
        resolveDir: process.cwd(),
      }))
    },
  }
}
