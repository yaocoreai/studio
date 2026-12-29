import fs from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

const cache = 'node_modules/.cache/studio/build.json'
const metadata = (stat) => [stat.size, stat.mtimeMs, stat.ctimeMs].join(':')
function collect(dir, result, observe) {
  observe?.(dir)
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) collect(path, result, observe)
    else if (entry.isFile()) result[path] = metadata(fs.statSync(path))
  }
}
export function inputs(coreOnly = false, observe) {
  const result = { node: process.version + process.platform + process.arch }
  for (const dir of ['packages', 'plugins', 'languages', 'presets', 'tools'])
    if (!(coreOnly && ['plugins', 'presets'].includes(dir)) && fs.existsSync(dir))
      collect(dir, result, observe)
  for (const path of [
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'node_modules/.package-lock.json',
    ...(coreOnly || !fs.existsSync('plugins')
      ? []
      : fs
          .readdirSync('plugins', { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => join('plugins', entry.name, 'node_modules/.package-lock.json'))),
  ]) {
    const stat = fs.statSync(path, { throwIfNoEntry: false })
    if (stat) result[path] = metadata(stat)
    if (observe && path.endsWith('/.package-lock.json') && fs.existsSync(dirname(path)))
      observe(dirname(path))
  }
  return result
}
export function changes(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (p) => before[p] !== after[p],
  )
}
export function cached() {
  try {
    const data = JSON.parse(fs.readFileSync(cache, 'utf8'))
    if (!data.inputs || !data.outputs?.['app.js'] || !data.outputs['catalog.json']) return
    for (const [name, signature] of Object.entries(data.outputs)) {
      const file = fs.lstatSync(join('dist', name), { throwIfNoEntry: false })
      if (!file?.isFile() || metadata(file) !== signature) return
    }
    return data
  } catch {
    return
  }
}
export function remember(snapshot, graph = {}) {
  const outputs = {}
  collect('dist', outputs)
  const entries = Object.entries(outputs).map(([path, value]) => [path.slice(5), value])
  fs.mkdirSync(dirname(cache), { recursive: true })
  const temp = cache + '.' + randomUUID()
  fs.writeFileSync(
    temp,
    JSON.stringify({ inputs: snapshot, graph, outputs: Object.fromEntries(entries) }),
  )
  fs.renameSync(temp, cache)
}
export function plan(paths, full = false, graph = {}) {
  const plugins = new Set()
  const providers = new Set()
  let shell = false,
    styles = false,
    restart = false,
    shared = false
  for (const path of paths) {
    const [dir, id, sub] = path.split('/')
    if (path.endsWith('.tsx') || path.endsWith('.css')) styles = true
    if (dir === 'plugins') {
      if (sub === 'server') {
        providers.add(id)
        restart = true
      } else {
        plugins.add(id)
        if (
          sub === 'capabilities.mjs' ||
          sub === 'plugin.json' || sub === 'skill' ||
          sub === 'package.json' ||
          sub === 'package-lock.json' ||
          sub === 'node_modules'
        ) {
          providers.add(id)
          restart = true
        }
      }
    } else if (dir === 'packages') {
      if (
        ['cli', 'server', 'services', 'extension-host'].includes(id) ||
        path === 'packages/sdk/server.mjs'
      ) {
        restart = true
        if (id === 'services' || id === 'sdk') providers.add('*')
      } else if (id === 'contracts') {
        restart = shared = shell = true
        providers.add('*')
      } else if (path === 'packages/ui/shadcn/theme.css') {
        shared = true
      } else if (!path.endsWith('.css')) {
        const consumers = Object.entries(graph).filter(([, sources]) => sources.includes(path))
        // Compiled views import the generated SDK, so their metafiles omit its original sources.
        if (consumers.length === 1 && consumers[0][0] === 'app.js') shared = true
        // New files and resolution changes may introduce previously unknown imports.
        if (!consumers.length) shared = shell = true
        for (const [owner] of consumers) {
          if (owner === 'app.js') shell = true
          else plugins.add(owner)
        }
      }
    }
    else full = true
  }
  return {
    full,
    restart: restart || full,
    shell: shell || full,
    styles: styles || full,
    shared: shared || full,
    plugins,
    providers,
  }
}
