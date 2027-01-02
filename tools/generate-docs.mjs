import ts from 'typescript'
import fs from 'node:fs'
import { join, relative, sep } from 'node:path'

// Resolve aliases and re-exports from the exact declarations shipped to plugin authors.
export function generateDocs(output) {
  const files = ['sdk', 'ui'].map((id) => join(output, 'plugin-types', id, 'index.d.ts'))
  const dom = join(output,'plugin-types/sdk/dom.d.ts')
  const core = join(output,'plugin-types/sdk/core.d.ts')
  const server = join(output, 'plugin-types/sdk/server.d.ts')
  const options = {
    types: ['react', 'react-dom', 'react-dom/client'],
    skipLibCheck: true,
    strictNullChecks: true,
    jsx: ts.JsxEmit.ReactJSX,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  }
  const host = ts.createCompilerHost(options)
  const entries = new Map()
  const cache = ts.createModuleResolutionCache(process.cwd(), host.getCanonicalFileName, options)
  host.resolveModuleNameLiterals = (imports, file) => imports.map(({text: name}) => {
    const result = ts.resolveModuleName(name, file, options, host, cache, undefined, ts.ModuleKind.ESNext)
    if (!name.startsWith('.') && !name.startsWith('@studio/') && result.resolvedModule?.isExternalLibraryImport)
      entries.set(name, result.resolvedModule.resolvedFileName)
    return result
  })
  const program = ts.createProgram([...files,dom,core,server], options, host)
  stagePeerTypes(program, entries, join(output, 'plugin-types/peers'))
  const checker = program.getTypeChecker()
  const internal = new Set([
    'ContextAPI',
    'ResourceLink', 'useResourceLink', 'ResourceLinks',
    'ViewRetention',
    'ViewerSelection',
    'setCurrentLanguage',
    'currentText',
  ])
  const clean = (s) =>
    s
      .replace(/\[officialOwner\]\?\s*:\s*string;?/g, '')
      .replace(/import\("[^"]+"\)\./g, '')
      .replace(/typeof import\("[^"]+"\)/g, 'namespace')
      .replace(/\s+/g, ' ')
      .trim()
  const typeString = (t) =>
    clean(checker.typeToString(t, undefined, ts.TypeFormatFlags.NoTruncation)).slice(0, 3200)
  const result = {}
  for (const [index, kind] of ['sdk', 'ui'].entries()) {
    const file = program.getSourceFile(files[index])
    const mod = checker.getSymbolAtLocation(file)
    const exportsOf = path => checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(path)))
    const neutral = new Set(kind==='sdk'?exportsOf(core).map(s=>s.name):[])
    const adapters = kind==='sdk'?exportsOf(dom).filter(s=>['mountView','connectPreview','openPreviewChannel'].includes(s.name)):[]
    const workers = kind === 'sdk' ? exportsOf(server).filter(symbol =>
      /^(embedRuntimeScript|ActivateWorker|ServerWorker|Worker[A-Z].*)$/.test(symbol.name)) : []
    result[kind] = [...checker.getExportsOfModule(mod),...adapters,...workers]
      .filter((e) => !internal.has(e.name))
      .map((e) => {
        const symbol = e.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(e) : e
        const typeOnly = !(symbol.flags & ts.SymbolFlags.Value)
        const decl = symbol.valueDeclaration || symbol.declarations?.[0] || file
        const type = typeOnly
          ? checker.getDeclaredTypeOfSymbol(symbol)
          : checker.getTypeOfSymbolAtLocation(symbol, decl)
        const description = ts.displayPartsToString(symbol.getDocumentationComment(checker))
        const example = symbol
          .getJsDocTags(checker)
          .filter((tag) => tag.name === 'example')
          .map((tag) => ts.displayPartsToString(tag.text))
          .join('\n')
        const call = type.getCallSignatures()[0]
        const first = call?.getParameters()[0]
        const props =
          first && kind === 'ui' && /^[A-Z]/.test(e.name) && !/^Glyph[A-Z]/.test(e.name)
            ? checker.getTypeOfSymbolAtLocation(first, decl)
            : typeOnly
              ? type
              : null
        const fields = props
          ?.getProperties()
          .filter((f) => !/^(__|aria-|on[A-Z].*Capture$)/.test(f.name))
          .map((f) => {
            const t = checker.getTypeOfSymbolAtLocation(f, decl)
            return (
              f.name +
              (f.flags & ts.SymbolFlags.Optional ? '?' : '') +
              ': ' +
              typeString(t).slice(0, 280)
            )
          })
        let signature =
          typeOnly && ts.isTypeAliasDeclaration(decl)
            ? clean(decl.type.getText()).slice(0, 3200)
            : typeString(type)
        if (signature === 'namespace' || (kind === 'ui' && !call && type.getProperties().length)) {
          signature = type
            .getProperties()
            .map((k) => e.name + '.' + k.name)
            .join('\n')
        }
        if (signature.includes(process.cwd()) || signature.includes('node_modules/'))
          throw Error('Nonportable declaration ' + e.name)
        if (kind === 'sdk' && call && signature.includes('=> {')) {
          const result = call.getReturnType()
          const methods = result.getProperties()
          if (
            methods.length &&
            methods.every(
              (f) => checker.getTypeOfSymbolAtLocation(f, decl).getCallSignatures().length,
            )
          ) {
            signature =
              signature.slice(0, signature.indexOf('=> {') + 4) +
              '\n' +
              methods
                .map(
                  (f) =>
                    '  ' + f.name + ': ' + typeString(checker.getTypeOfSymbolAtLocation(f, decl)),
                )
                .join('\n') +
              '\n}'
          }
        }
        return {
          name: e.name,
          module: workers.includes(e)?'@studio/sdk/server':kind==='ui'?'@studio/ui':neutral.has(e.name)?'@studio/sdk':adapters.includes(e)?'@studio/sdk/dom':'@studio/sdk/react',
          typeOnly,
          signature,
          description,
          fields,
          example: example || undefined,
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }
  fs.writeFileSync(join(output, 'reference.json'), JSON.stringify(result))
}

// Preserve relative imports in the public declaration graph. TypeScript consults
// these type roots only after normal module resolution, never for runtime code.
function stagePeerTypes(program, entries, dest) {
  const packages = new Set()
  const modulePath = file => relative('node_modules', file).split(sep).join('/')
  for (const file of program.getSourceFiles()) {
    if (program.isSourceFileDefaultLibrary(file)) continue
    const path = modulePath(file.fileName)
    if (!path.startsWith('.')) {
      if (!file.isDeclarationFile || path.includes('/node_modules/'))
        throw Error('Unexpected public type dependency: ' + path)
      fs.cpSync(file.fileName, join(dest, path))
      packages.add(path.split('/').slice(0, path.startsWith('@') ? 2 : 1).join('/'))
    }
  }
  for (const name of packages) {
    for (const file of ['LICENSE', 'LICENSE.md', 'LICENSE.txt']) {
      const source = join('node_modules', name, file)
      if (fs.existsSync(source)) fs.cpSync(source, join(dest, name, file))
    }
  }
  for (const [name, file] of entries) {
    const path = modulePath(file)
    if (path.startsWith('@types/')) continue
    if (path.startsWith('.') || !/^(@?[\w.-]+\/)*[\w.-]+$/.test(name) ||
        name.split('/').includes('..') || !fs.existsSync(join(dest, path)))
      throw Error('Invalid public type entry: ' + name)
    const folder = join(dest, name)
    fs.mkdirSync(folder, { recursive: true })
    const types = relative(folder, join(dest, path)).split(sep).join('/')
    fs.writeFileSync(join(folder, 'package.json'), JSON.stringify({ types }))
  }
}
