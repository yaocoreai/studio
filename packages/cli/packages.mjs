import fs from 'node:fs'
import { join, resolve, relative } from 'node:path'
import { execFileSync } from 'node:child_process'
import { check, idPattern } from '../contracts/index.mjs'
import { atomic, userStudioHome } from '../services/files.mjs'
import {withHosts,hostRecord} from '../services/host-profile.mjs'
import { base } from '../services/environment.mjs'
import { packageAt, discover, pluginPath } from './workspace.mjs'
const print = (value) => {
  console.log(JSON.stringify(value, null, 2))
  return true
}
const catalog = () => JSON.parse(fs.readFileSync(join(base, 'dist/catalog.json')))
const repo = /^(?:github:|https:\/\/github\.com\/)?([\w.-]+\/[\w.-]+?)(?:\.git)?(#[\w./-]+)?$/
const npmName = /^((?:@[\w.-]+\/)?[a-z0-9_][\w.-]*)(?:@[\w.^~+*-]+)?$/
export function packageSpec(input, source) {
  check(input && !input.startsWith('-'), 'Expected a package')
  check(!source || ['npm', 'github', 'local'].includes(source), 'Unknown source')
  if (source === 'local' || (!source && /^(?:file:|\.{1,2}\/|\/)/.test(input)))
    return 'file:' + fs.realpathSync(input.replace(/^file:/, ''))
  const gh = repo.exec(input)
  if (source === 'github' || (!source && gh)) {
    check(gh && !gh[1].includes('..') && !gh[2]?.includes('..'), 'Invalid GitHub repository')
    return 'github:' + gh[1] + (gh[2] ?? '')
  }
  const spec = input.replace(/^npm:/, '')
  check(npmName.test(spec), 'Expected npm package, GitHub repository or local path')
  return spec
}
export async function manage(cmd, args, scope) {
  const global = scope === 'global' || args.includes('-g') || args.includes('--global')
  const local = scope === 'local' || args.includes('--local')
  check(!(global && local), 'Conflicting plugin scopes')
  const root = global ? userStudioHome() : fs.realpathSync(process.cwd())
  let source, registry
  const names = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (['-g', '--global', '--local', '--json'].includes(arg)) continue
    if (arg === '--help')
      return print({
        usage: 'stu ' + cmd + ' [SOURCE] [-g] [--source npm|github|local] [--registry URL]',
      })
    const opt = /^(--source|-s|--r|--registry)(?:=(.*))?$/.exec(arg)
    if (opt) {
      const val = opt[2] ?? args[++i]
      check(val && !val.startsWith('-'), 'Missing option value')
      if (opt[1] === '--registry') {
        const url = new URL(val)
        check(
          ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password,
          'Invalid registry',
        )
        registry = url.href
      } else source = val
    } else {
      check(!arg.startsWith('-'), 'Unsupported plugin option')
      names.push(arg)
    }
  }
  check(names.length <= 1, 'Expected one plugin')
  const target = names[0]
  const npm = (...argv) =>
    execFileSync(
      'npm',
      [
        ...argv,
        '--prefix',
        root,
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--include=dev',
        ...(registry ? ['--registry', registry] : []),
      ],
      {
        cwd: root,
        encoding: 'utf8',
        timeout: 120000,
        maxBuffer: 8 << 20,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', npm_config_ignore_scripts: 'true' },
      },
    )
  if (cmd === 'search') {
    check(target, 'Expected search term')
    fs.mkdirSync(root, { recursive: true })
    return print(JSON.parse(npm('search', 'studio-plugin', target, '--json')))
  }
  if (['list', 'ls', 'info'].includes(cmd)) {
    const rows = [
      ...discover(root, global ? 'global' : local ? 'local' : undefined),
      ...Object.values(withHosts(catalog())).map(meta=>{
        const host=hostRecord(meta)
        return host?{...meta,reference:host.packageName,version:host.version}:meta
      }),
    ]
    const data = rows.map(({ id, title, version, cli, contracts, folder, reference }) => ({
      id,
      title,
      reference,
      version: version ?? (folder ? packageAt(folder).version : undefined),
      commands: cli?.commands,
      contracts: contracts?.map((c) => c.id),
    }))
    if (cmd !== 'info') return print(data)
    const row = data.find((p) => p.id === target || p.reference === target)
    check(row, 'Unknown plugin')
    return print(row)
  }
  const file = join(root, 'package.json')
  if (fs.existsSync(file))
    check(fs.realpathSync(file) === file && fs.statSync(file).nlink === 1, 'Linked package rejected')
  const before = packageAt(root)
  const refs = [...(before.studio?.plugins ?? [])]
  check(
    Array.isArray(before.studio?.plugins ?? []) && refs.every((v) => typeof v === 'string'),
    'Expected studio.plugins array',
  )
  const describe = (ref) => packageAt(pluginPath(root, ref)).studio?.id
  const find = (name) => refs.find((r) => r === name || describe(r) === name)
  const disabled = new Set(before.studio?.disabled ?? [])
  const ref = target && find(target)
  const lock=join(root,'package-lock.json')
  if(fs.existsSync(lock))check(fs.realpathSync(lock)===lock&&fs.statSync(lock).nlink===1,'Linked lockfile rejected')
  const snapshots = [file, lock].map((path) => [
    path,
    fs.existsSync(path) ? fs.readFileSync(path) : null,
  ])
  let invoked = false
  try {
    let pkg = before
    if (['enable', 'disable', 'uninstall'].includes(cmd)) {
      check(ref, 'Unknown plugin')
      const id = describe(ref) ?? ref
      disabled.delete(id)
      if (cmd === 'disable') disabled.add(id)
      if (cmd === 'uninstall') {
        refs.splice(refs.indexOf(ref), 1)
        if (!ref.startsWith('.') && Object.hasOwn(before.devDependencies ?? {}, ref)) {
          invoked = true
          npm('uninstall', ref)
          pkg = packageAt(root)
        }
      }
    } else {
      check(!source || target, 'Missing source')
      if (cmd === 'update' && target) check(ref, 'Unknown plugin')
      if (
        cmd === 'link' ||
        (target && cmd !== 'update' && source !== 'npm' && source !== 'github' && fs.existsSync(target))
      ) {
        check(target, 'Local directory required')
        const path = fs.realpathSync(target)
        const rel = relative(root, path)
        check(rel, 'Cannot link the project to itself')
        const key = rel.startsWith('../') ? rel : './' + rel
        if (!refs.includes(key)) refs.push(key)
      } else {
        const spec = target && cmd !== 'update' ? packageSpec(target, source) : undefined
        const jobs = (ref ? [ref] : refs).filter((r) => !r.startsWith('.'))
        if (!spec && !jobs.length) return print({ plugins: refs })
        invoked = true
        if (!fs.existsSync(file)) atomic(file, { private: true })
        if (cmd === 'update') npm('update', ...jobs)
        else if (spec) npm('install', '--save-dev', spec)
        else npm('install')
        pkg = packageAt(root)
        if (spec) {
          const name = spec.startsWith('file:')
            ? packageAt(spec.slice(5)).name
            : spec.startsWith('github:')
              ? Object.keys(pkg.devDependencies ?? {}).find((k) =>
                  pkg.devDependencies[k].includes(spec.slice(7).split('#')[0]),
                )
              : npmName.exec(spec)[1]
          check(
            name && Object.hasOwn(pkg.devDependencies ?? {}, name),
            'Could not identify installed plugin',
          )
          if (!refs.includes(name)) refs.push(name)
        }
      }
      const ids = new Set()
      for (const key of refs) {
        const p = packageAt(pluginPath(root, key)).studio
        check(
          p?.type === 'plugin' && (!p.client || global) && (p.runtime!=='host'||global) &&
            p.apiVersion === 1 &&
            typeof p.id === 'string' &&
            idPattern.test(p.id) &&
            !['studio', 'stu'].includes(p.id) &&
            !Object.hasOwn(catalog(), p.id) &&
            !ids.has(p.id),
          'Invalid, duplicate or reserved plugin: ' + key,
        )
        ids.add(p.id)
      }
    }
    const studio = { ...pkg.studio, plugins: refs }
    if (disabled.size) studio.disabled = [...disabled]
    else delete studio.disabled
    if (JSON.stringify(studio) !== JSON.stringify(pkg.studio)) atomic(file, { ...pkg, studio })
    return print({ plugins: refs, disabled: [...disabled] })
  } catch (error) {
    if (invoked)
      for (const [path, data] of snapshots) {
        if (data) fs.writeFileSync(path, data)
        else fs.rmSync(path, { force: true })
      }
    throw error
  }
}
