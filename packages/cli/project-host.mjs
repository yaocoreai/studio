import { ordinaryBuild, developmentTrust } from '../services/development-trust.mjs'
import { githubRelease } from '../services/github-release.mjs'
import { fork } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { check, idPattern } from '../contracts/index.mjs'
import { environment, base } from '../services/environment.mjs'
import { userStudioHome, hash } from '../services/files.mjs'
import { formatDevelopmentPlan } from '../services/terminal-plan.mjs'
import { localPlugin, fingerprint } from './plugin-development.mjs'

// Build in a separate process. Only the owner stages and authenticates the
// resulting archive. The builder has no channel for credential prompts.
export function projectHost(root, server) {
  const trust=developmentTrust(root)
  let preview
  function stop(child) {
    if (!child || child.exitCode !== null || child.signalCode) return
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 4000)
    timer.unref()
    child.once('exit', () => clearTimeout(timer))
  }
  server.once('close', () => stop(preview))
  return async (request, { ask, valid, signal }) => {
    const { action, id } = request
    const global = action === 'install' && request.global === true
    check(
      ['dev', 'deploy', 'install'].includes(action) && typeof id === 'string' && idPattern.test(id),
      'INVALID_INPUT',
    )
    const home = global ? userStudioHome() : join(userStudioHome(),'projects',hash(root))
    const opts = {
      root,
      home,
      base,
      inherited: !global,
      trustDir: global ? undefined : join(dirname(userStudioHome()), '.studio-trust'),
      installReview: { valid, ask, id, signal, localBuild: action === 'deploy' },
    }
    const env = environment(opts)
    if (action === 'install') {
      const { stage, integrity, registry, source, release } = request
      check(
        typeof stage === 'string' &&
          /^[A-Za-z0-9]{6}$/.test(stage) &&
          typeof integrity === 'string' &&
          /^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity) &&
          (source === 'npm' ? registry === hash(process.env.npm_config_registry || 'https://registry.npmjs.org/')
            : source === 'github' || source === 'local'),
        'INVALID_PACKAGE',
      )
      const folder = join(fs.realpathSync(tmpdir()), 'studio-pack-' + stage)
      const archive = join(folder, 'review.tgz')
      const directory = fs.lstatSync(folder)
      const stat = fs.lstatSync(archive)
      check(
        directory.isDirectory() &&
          (!process.getuid || (directory.uid === process.getuid() && !(directory.mode & 0o077))) &&
          stat.isFile() &&
          stat.nlink === 1 &&
          fs.realpathSync(archive) === archive,
        'INVALID_PACKAGE',
      )
      valid()
      opts.installReview.source = source
      if (source === 'github') {
        const spec = 'github:' + release.repository + '#' + release.tag
        opts.installReview.release = await githubRelease(spec, AbortSignal.any([signal, AbortSignal.timeout(60000)]))
        valid()
      }
      opts.installReview.packageName = request.packageName
      opts.installReview.integrity = integrity
      return env.manage('plugin', 'install', archive, { yes: true, integrity, locale: 'en' })
    }
    const plan = await localPlugin(action, id, { opts, env, dry: true, silent: true })
    opts.installReview.packageName = plan.packageName
    const stamp = hash(JSON.stringify([plan, fingerprint(plan.source)]))
    const trusted = () => trust.current().mode === 'develop'
    if (trusted() && ordinaryBuild(plan)) {
      opts.installReview.allowLocal = meta => {
        valid()
        check(trusted(),'TRUST_REVOKED')
        return meta.id===id && ordinaryBuild(meta)
      }
    } else await ask({ stage: 'build', action, id, details: formatDevelopmentPlan(plan) })
    valid()
    const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-review-'))
    const archive = join(temp, 'plugin.tgz')
    let child
    const abort = () => stop(child)
    try {
      child = fork(new URL('./project-review.mjs', import.meta.url), [action, id, stamp, archive], {
        cwd: root,
        execArgv: [],
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      })
      signal.addEventListener('abort', abort, { once: true })
      const result = await new Promise((resolve, reject) => {
        const fail = () => reject(Error('PROJECT_BUILD_FAILED'))
        child.once('error', fail)
        child.once('exit', () => {
          if (preview === child) preview = undefined
          fail()
        })
        child.once('message', (value) => (value?.id === id ? resolve(value) : fail()))
      })
      valid()
      if (action === 'dev') {
        stop(preview)
        preview = child
        child.pluginId = id
        return result
      }
      const stat = fs.lstatSync(archive)
      check(
        stat.isFile() && stat.nlink === 1 && fs.realpathSync(archive) === archive,
        'INVALID_PACKAGE',
      )
      const row = await env.manage('plugin', 'install', archive, {
        yes: true,
        localBuild: true,
        locale: 'en',
      })
      if (preview?.pluginId === id) stop(preview)
      return { id, version: row.version, deployed: true }
    } finally {
      signal.removeEventListener('abort', abort)
      if (preview !== child) stop(child)
      fs.rmSync(temp, { recursive: true, force: true })
    }
  }
}
