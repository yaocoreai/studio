import { finderHarness } from './finder.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { compileArtifact } from '../../packages/cli/artifact.mjs'

test(
  'Orbit builds and launches a signed macOS client with no official client installed',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'orbit-'))
    const path = (...args) => join(home, ...args),
      kit = path('kit'),
      dist = join(kit, 'dist')
    const env = { ...process.env, HOME: home, TMPDIR: home }
    for (const k in env) if (k.startsWith('STUDIO_')) delete env[k]
    const run = (program, ...args) =>
      execFileSync(program, args, { env, cwd: home, encoding: 'utf8', timeout: 120000 })
    const cli = (...args) => run(process.execPath, join(kit, 'packages/cli/index.mjs'), ...args)
    const wait = async (name, n = 200) => {
      for (let i = 0; i < n; i++) {
        if (fs.existsSync(path(name))) return fs.readFileSync(path(name), 'utf8')
        if (name !== 'closed' && fs.existsSync(path('closed'))) break
        await sleep(150)
      }
      throw Error('Missing ' + name + ' ' + fs.readFileSync(path('error.log'), 'utf8').slice(-1200))
    }
    t.after(async () => {
      if (fs.existsSync(path('pids')) && !fs.existsSync(path('closed'))) {
        fs.writeFileSync(path('stop'), '')
        await wait('closed', 60)
      }
      fs.rmSync(home, { recursive: true, force: true })
    })
    fs.mkdirSync(path('Sample Notes'))
    fs.writeFileSync(path('error.log'), '')
    for (const key of ['packages', 'languages', 'package.json', 'dist'])
      fs.cpSync(resolve(key), join(kit, key), {
        recursive: true,
        filter: (file) =>
          (key === 'dist' || !file.includes('/node_modules')) && file !== resolve('dist/clients'),
      })
    fs.symlinkSync(resolve('node_modules'), join(kit, 'node_modules'), 'dir')
    fs.mkdirSync(join(kit, 'presets'))
    fs.writeFileSync(
      join(kit, 'presets/desktop.json'),
      JSON.stringify({ clients: ['orbit'], defaultClient: 'orbit' }),
    )
    const src = join(kit, 'clients/orbit'),
      out = join(dist, 'clients/orbit')
    fs.cpSync(resolve('tests/macos/orbit'), src, { recursive: true })
    fs.mkdirSync(out, { recursive: true })
    await compileArtifact(join(src, 'view'), out, undefined, { sdk: join(dist, 'plugin-sdk') })
    const config = join(dist, 'distribution.json'),
      meta = JSON.parse(fs.readFileSync(config))
    meta.product = { id: 'org.example.orbit', name: 'Orbit', version: '1.0.0' }
    const style = join(kit, 'orbit-style')
    const compiled = join(dist, 'plugins/orbit-style')
    fs.mkdirSync(style)
    fs.mkdirSync(compiled)
    fs.writeFileSync(join(style, 'package.json'), JSON.stringify({
      name: 'orbit-style', version: '1.0.0',
      studio: {type: 'plugin', id:'orbit-style', apiVersion:1, contributes:{slots:[
        {slot:'ui.themes', id:'indigo',title:'Indigo',light:{primary:'234 66% 48%'}},
      ]}}
    }))
    await compileArtifact(style, compiled)
    meta.extensions = [...meta.extensions.filter(p => p !== 'plugins/theme-zinc'), 'plugins/orbit-style']
    fs.writeFileSync(config, JSON.stringify(meta))
    const keys = generateKeyPairSync('ed25519')
    fs.writeFileSync(path('private.pem'), keys.privateKey.export({ type: 'pkcs8', format: 'pem' }), {
      mode: 0o600,
    })
    fs.writeFileSync(path('public.pem'), keys.publicKey.export({ type: 'spki', format: 'pem' }))
    assert.deepEqual(
      JSON.parse(cli('client', 'list')).map((c) => c.id),
      ['orbit'],
    )
    cli('distribution', 'build', config, '--sign-key', path('private.pem'), '--output', path('release'))
    for (const prefix of ['clients', 'dist/clients'])
      assert.deepEqual(fs.readdirSync(path('release/runtime', prefix)), ['orbit'])
    console.log('Orbit-only release signed')
    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          [
            resolve('packages/cli/index.mjs'),
            'distribution',
            'app',
            path('release'),
            '--output',
            path('Wrong.app'),
            '--public-key',
            path('public.pem'),
          ],
          { cwd: home, env, stdio: 'pipe' },
        ),
      /Distribution client mismatch/,
    )
    assert(!fs.existsSync(path('Wrong.app')))
    cli(
      'distribution',
      'app',
      path('release'),
      '--output',
      path('Orbit.app'),
      '--public-key',
      path('public.pem'),
    )
    const app = path('Applications/Orbit.app')
    fs.mkdirSync(path('Applications'))
    run('/usr/bin/ditto', path('Orbit.app'), app)
    run('/usr/bin/codesign', '--verify', '--strict', '--deep', app)
    console.log('Installed signature verified')
    const finder = process.argv.includes('--finder')
      ? finderHarness(home, (...args) => run(...args).trim())
      : null
    const folder = path("Orbit's \u793a\u4f8b")
    const file = join(folder, 'fixture #1.md')
    fs.mkdirSync(folder)
    fs.writeFileSync(file, '# Orbit')
    const targets = finder ? [undefined, folder, file, undefined] : [undefined, undefined]
    for (const [index, target] of targets.entries()) {
      if (index) {
        for (const file of ['stop', 'closed', 'visible', 'mounted.json', 'pids'])
          fs.unlinkSync(path(file))
      }
      if (index === 1) {
        for (const artifact of ['kit', 'release', 'Orbit.app', 'private.pem', 'public.pem'])
          fs.rmSync(path(artifact), { recursive: true })
      }
      if (finder) {
        console.log('Finder Orbit', target === file ? 'file' : target ? 'folder' : 'icon')
        finder.launch(app, target)
      } else if (index) {
        run('/usr/bin/open', '-n', '--env', 'HOME=' + home, '--env', 'TMPDIR=' + home, app)
      } else cli('client', 'start')
      const [pid, child] = (await wait('pids')).split(' ').map(Number)
      assert(
        run('/bin/ps', '-ww', '-p', String(pid), '-o', 'command=').includes(
          app + '/Contents/MacOS/Orbit',
        ),
      )
      const result = JSON.parse(await wait('mounted.json'))
      assert.equal(await wait('visible'), 'visible')
      assert.equal(result.theme, 'orbit-style:indigo')
      assert.equal(result.pid, child)
      // Single-file clients get no workspace authority. Bootstrap still identifies the file.
      assert.equal(result.root, target === file ? '' : target ? folder : path('Sample Notes'))
      if (target === file) {
        const origin = 'http://127.0.0.1:' + result.port
        const token = (await (await fetch(origin)).text()).match(/name="studio" content="([^"]+)"/)[1]
        const { value } = await (await fetch(origin + '/api', {
          method: 'POST',
          headers: { origin, 'x-studio': token },
          body: JSON.stringify({ op: 'bootstrap' }),
        })).json()
        assert.equal(value.root, folder)
        assert.equal(value.name, 'fixture #1.md')
      }
      finder?.check()
      assert.equal(result.mode, 'window')
      assert.equal(result.executable, app + '/Contents/Resources/release/runtime/node')
      console.log('Installed native window, embedded runtime and authenticated client view verified')
      fs.writeFileSync(path('stop'), '')
      await wait('closed')
      assert.throws(() => process.kill(child, 0), { code: 'ESRCH' })
    }
    run('/usr/bin/codesign', '--verify', '--strict', '--deep', app)
    console.log('Standalone restart and signature verified after removing build kit')
  },
)
