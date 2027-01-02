import { toolOwners } from './build-plan.mjs'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { relative, resolve } from 'node:path'

const tests = (...names) => names.map((name) => 'tests/integration/' + name + '.test.mjs')
const fast = tests('skills', 'discovery-flow', 'test-plan')
const contracts = tests(
  'contract-registry',
  'sdk-core',
  'kit-example',
  'worker-requests',
  'resource-mounts',
  'plugin-grants',
  'plugin-security',
  'public-capabilities',
  'project-access',
)
const docs = tests('documentation', 'skills')
const shared = new Map([
  ['layout', tests('overlay-boundaries', 'loading-ui', 'keybindings', 'appearance-providers')],
  ['proxy', tests('web-runtime')],
  ['web-preview', tests('web-runtime')],
  ['mdx', tests('document-compiler')],
  ['dashboard', tests('greeting')],
])
const heavy = ['Regression / ']
export function suite(kind) {
  return [
    ...fs.globSync(['tests/' + kind + '/*.test.mjs', 'plugins/*/tests/' + kind + '/*.test.mjs']),
  ].sort()
}
export function changedFiles() {
  const git = (...args) =>
    execFileSync('git', args, { encoding: 'utf8' }).split('\0').filter(Boolean)
  return [
    ...git('diff', '--no-renames', '--name-only', '-z', 'HEAD'),
    ...git('ls-files', '--others', '--exclude-standard', '-z'),
  ]
}
export function select(mode, args = []) {
  const files = new Set()
  let build = false,
    browser = false,
    skip = [],
    exact = false
  function add(list) {
    for (const f of list) files.add(f)
  }
  function plugin(id) {
    if (!/^[a-z][a-z0-9-]*$/.test(id) || !fs.existsSync('plugins/' + id + '/package.json'))
      throw Error('Unknown plugin ' + id)
    build = true
    const own = [...fs.globSync('plugins/' + id + '/tests/integration/*.test.mjs')]
    const related = [...own, ...(shared.get(id) ?? [])]
    add(related.length ? related : contracts)
    skip = heavy
  }
  if (mode === 'fast') add(fast)
  else if (mode === 'docs') add(docs)
  else if (mode === 'contracts') {
    build = true
    add(contracts)
  } else if (mode === 'plugin') {
    if (!args.length) throw Error('Specify a plugin ID')
    args.forEach(plugin)
  } else if (mode === 'changed') {
    let fullIntegration = false
    for (const raw of args.length ? args : changedFiles()) {
      const f = relative(process.cwd(), resolve(raw)).replaceAll('\\', '/')
      const owners = toolOwners(f)
      if (
        /^(docs\/|README|AGENTS\.md|packages\/cli\/(guides\/|kit\.md|commands\.mjs)|tools\/(?:maintenance\/|manuals\/)|tools\/command-docs\.mjs|plugins\/[^/]+\/(docs\/|skill\/|README))/.test(
          f,
        )
      )
        add(docs)
      else if (
        /^(plugins\/[^/]+\/)?tests\/(integration|e2e)\/[^/]+\.test\.mjs$/.test(f) &&
        fs.existsSync(f)
      ) {
        add([f])
        exact = true
        build = true
        browser ||= f.includes('/e2e/')
      } else if (
        f.startsWith('plugins/') &&
        fs.existsSync(f.split('/').slice(0, 2).join('/') + '/package.json')
      )
        plugin(f.split('/')[1])
      else if (owners.length) owners.forEach(plugin)
      else if (f.startsWith('languages/')) {
        build = true
        add(tests('language', 'translation-coverage'))
      } else if (f.startsWith('packages/')) {
        build = true
        add(contracts)
        add(tests('runtime', 'architecture'))
      } else {
        build = true
        fullIntegration = true
        exact = true
      }
    }
    if (fullIntegration) add(suite('integration'))
    if (!files.size) add(fast)
    if (exact) skip = []
  } else if (['integration', 'e2e'].includes(mode)) {
    build = true
    browser = mode === 'e2e'
    add(suite(mode))
  } else throw Error('Unknown test suite ' + mode)
  return { files: [...files].sort(), build, browser, skip }
}
