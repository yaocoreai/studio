// Run with a disposable installed CLI, a local fixture registry, Python 3 and Chrome.
// node tests/independent/game.mjs /absolute/fixture/node_modules/.bin/studio
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, isAbsolute } from 'node:path'
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import { promisify } from 'node:util'
import { spawn, execFile, execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
const studio = process.argv[2]
assert(process.platform === 'darwin' && isAbsolute(studio) && fs.existsSync(studio))
assert(
  /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(process.env.npm_config_registry),
  'Use a loopback npm fixture',
)
const d = fs.realpathSync(tmpdir()),
  root = fs.mkdtempSync(join(d, 'isolated-')),
  game = join(root, 'rpg'),
  other = join(root, 'site')
for (const p of [game, other, join(root, 'home'), join(root, 'bin'), join(root, 'tmp')])
  fs.mkdirSync(p)
fs.writeFileSync(join(root, 'bin/open'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
import {seed} from '../fixtures/authorization.mjs'
seed(join(root,'home'),'Fictional Quest 2026!')
const env = {
  npm_config_registry: process.env.npm_config_registry,
  npm_config_audit: 'false',
  npm_config_fund: 'false',
  npm_config_update_notifier: 'false',
  HOME: join(root, 'home'),
  TMPDIR: join(root, 'tmp'),
  LC_ALL: 'en_US.UTF-8',
  PATH: root + '/bin:' + dirname(studio) + ':' + process.env.PATH,
}

const opts = { cwd: game, env, encoding: 'utf8', timeout: 60000 }
const cli = (...args) => execFileSync('studio', args, opts)
const ext = (...args) => JSON.parse(cli('extension', ...args, '--json'))
const write = (path, s) =>
  fs.writeFileSync(join(game, path), typeof s === 'string' ? s : JSON.stringify(s))
const agents = () => fs.readFileSync(join(game, 'AGENTS.md'), 'utf8')
const procs = new Set()
let browser, simulation
function tty(args, cwd = game, answer = 'y') {
  const p = spawn(
    'python3',
    [fileURLToPath(new URL('./terminal.py', import.meta.url)), studio, ...args],
    { cwd, env: { ...env, ANSWER: answer } },
  )
  procs.add(p)
  p.log = ''
  for (const pipe of [p.stdout, p.stderr]) pipe.on('data', (b) => (p.log += b))
  p.done = new Promise((resolve) =>
    p.once('exit', (code) => {
      procs.delete(p)
      resolve(code)
    }),
  )
  return p
}
async function stop(p) {
  if (procs.has(p)) {
    p.kill()
    await p.done
  }
}
async function until(fn, label) {
  for (let i = 0; i < 160; i++) {
    if (await fn()) return
    await delay(150)
  }
  throw Error(label)
}
async function url(p) {
  await until(() => p.log.match(/http:\/\/127.0.0.1:\d+/) || p.exitCode != null, 'launch')
  const result = p.log.match(/http:\/\/127.0.0.1:\d+/)?.[0]
  if (!result) throw Error('Terminal launch failed')
  return result
}
try {
  console.log('fixture', root, cli('--version'))
  write('package.json', { name: 'quest', private: true })
  fs.mkdirSync(join(game, 'src'))
  write(
    'src/battle.mjs',
    `
import fs from 'node:fs'
const source='hero.inspector/index.md'
let hp=1200
const timer=setInterval(()=>{
  const next=/^Knight HP (\\d+)$/.exec(fs.readFileSync(source,'utf8'))
  if(next && Number(next[1])!==hp){
    hp=Number(next[1])
    process.stdout.write('HP '+hp+'\\n')
  }
},100)
process.on('SIGTERM',()=>clearInterval(timer))
`,
  )
  let server = tty(['.'])
  let base = await url(server)
  assert.match(server.log, /\[y\/N\]/)
  assert.match(agents(), /studio\/development.md/)
  assert(!agents().includes('skill canvas'))
  assert(!fs.existsSync(join(game, '.studio')))
  console.log('first launch', base)
  assert.match(cli('extension', 'skill', 'studio/development.md'), /list --sources/)
  assert.deepEqual(ext('list', '--sources'), [])
  const { source } = ext('create', 'inspector', '--local')
  const [createdSource] = ext('list', '--sources')
  assert.equal(createdSource.id, 'inspector')
  assert.equal(createdSource.source, source)
  assert(source.startsWith(join(env.HOME, '.studio/projects') + '/'))
  assert(!fs.existsSync(join(game, '.studio')))
  const writeSource = (name, text) => fs.writeFileSync(join(source, name), text)
  const pkg = JSON.parse(fs.readFileSync(join(source, 'package.json')))
  pkg.studio.proactiveSkill = true
  writeSource('package.json', JSON.stringify(pkg))
  const path = 'hero.inspector'
  fs.mkdirSync(join(game, path))
  write(path + '/index.md', 'Knight HP 1200')
  simulation = spawn(process.execPath, ['src/battle.mjs'], { cwd: game, env })
  let events = ''
  simulation.stdout.on('data', (b) => (events += b))
  const update = (v) =>
    writeSource(
      'index.tsx',
      fs
        .readFileSync(join(source, 'index.tsx'), 'utf8')
        .replace('item.name', '"Character ' + v + '"')
        .replace(
          '<Textarea',
          '<meter aria-label="Hit points" min={0} max={1500} value={Number(text.split(" ").at(-1)) || 0} /><Textarea',
        ),
    )
  update('One')
  writeSource(
    'skill/SKILL.md',
    '---\nname: inspector\ndescription: Inspect hero attributes.\n---\nRead the hero project.',
  )
  execFileSync('npm', ['install', '--ignore-scripts'], { ...opts, cwd: source })
  execFileSync('npm', ['run', 'typecheck'], { ...opts, cwd: source })
  assert.equal(ext('dev', 'inspector', '--dry-run').id, 'inspector')
  const denied = tty(['extension', 'dev', 'inspector', '--no-open'], game, 'n')
  assert.equal(await denied.done, 1)
  assert(!fs.existsSync(join(game, '.studio/extensions.lock.json')))
  browser = await chromium.launch({ channel: 'chrome', env })
  const page = await browser.newPage({ locale: 'en-US' })
  page.setDefaultTimeout(16000)
  const failures = []
  page.on('response', (r) => {
    if (r.status() >= 400 && ['script', 'stylesheet', 'font'].includes(r.request().resourceType()))
      failures.push(r.url())
  })
  const open = async (name, addr = base) => {
    let res = JSON.parse(cli('open', name, '-p', new URL(addr).port, '--no-open', '--json'))
    await page.goto(res.resources[0].url)
  }
  const layout = page.frameLocator('iframe[data-plugin=layout]')
  const explorer = layout.frameLocator('iframe[data-plugin=explorer]:visible')
  const inspector = explorer.frameLocator('iframe[data-plugin=inspector]:visible')
  await page.goto(base)
  await layout.getByText('Welcome', { exact: true }).first().waitFor()
  await until(() => JSON.parse(cli('status', '--json')).projectHost, 'review host')
  const review = async (action, decline = false) => {
    const result = promisify(execFile)(
      'studio',
      ['extension', action, 'inspector', '--yes', '--json'],
      opts,
    ).then(
      ({ stdout }) => JSON.parse(stdout),
      (error) => ({ error: error.stderr }),
    )
    const build = layout.getByRole('dialog').filter({ hasText: 'Review project build' })
    await build
      .getByText(/read, write/)
      .first()
      .waitFor()
    if (decline) {
      await build.getByRole('button', { name: 'Cancel' }).click()
      assert.match((await result).error, /REVIEW_CANCELLED/)
      return
    }
    await build.getByRole('button', { name: 'Trust and build' }).click()
    if (action === 'deploy') {
      const install = layout.getByRole('dialog').filter({ hasText: 'Install plugin' })
      await install.getByText(/Hash: [a-f0-9]{64}/).waitFor()
      await install.getByLabel('Authorization password',{exact:true}).fill('Fictional Quest 2026!')
      await install.getByRole('button', { name: 'Install and authorize' }).click()
    }
    const answer = await result
    assert(!answer.error, answer.error)
    return answer
  }
  await review('deploy', true)
  assert(!fs.existsSync(join(game, '.studio/extensions.lock.json')))
  const preview = await review('dev')
  assert.equal(preview.hosted, true)
  const previewUrl = preview.url
  console.log('preview', previewUrl)
  await open(path, previewUrl)
  await inspector.getByText('Character One').waitFor()
  const input = inspector.getByRole('textbox', { name: 'index.md' })
  assert.equal(await input.inputValue(), 'Knight HP 1200')
  writeSource(
    'index.tsx',
    fs.readFileSync(join(source, 'index.tsx'), 'utf8').replace('Character One', 'Character Two'),
  )
  await inspector.getByText('Character Two').waitFor()
  const verified = JSON.parse(cli('open', path, '-p', String(preview.port), '--verify', '--json'))
  assert.deepEqual(verified.verification, { visible: true, viewer: 'inspector', ready: true })
  console.log('hot reload passed')
  await page.goto(base)
  await until(
    () =>
      page.frames().some((f) => f.url().includes('localhost')) &&
      Promise.all(
        page.frames().map((f) =>
          f
            .getByText('No open tasks')
            .count()
            .catch(() => 0),
        ),
      ).then((v) => v.some(Boolean)),
    'dashboard',
  )
  assert(!(await layout.getByText('Add the workbench guide to this folder?').count()))
  assert.equal(ext('deploy', 'inspector', '--dry-run').id, 'inspector')
  assert.equal((await review('deploy')).deployed, true)
  cli('extension', 'create', 'sample', '--standalone')
  cli('extension', 'build', 'sample')
  cli('extension', 'pack', 'sample')
  const archive = fs.readdirSync(game).find((name) => name.endsWith('.tgz'))
  assert(archive)
  const installPackage = () =>
    promisify(execFile)(
      'studio',
      ['extension', 'install', './' + archive, '--local', '--yes', '--json'],
      opts,
    ).then(
      ({ stdout }) => JSON.parse(stdout),
      (error) => ({ error: error.stderr }),
    )
  const dialog = layout.getByRole('dialog').filter({ hasText: 'Install plugin' })
  const deniedPackage = installPackage()
  await dialog.getByLabel('Authorization password').fill('Incorrect fictional value')
  await dialog.getByRole('button', { name: 'Install and authorize' }).click()
  assert((await deniedPackage).error)
  await dialog.waitFor({ state: 'hidden' })
  assert(!ext('list', '--local').some((row) => row.id === 'sample'))
  const acceptedPackage = installPackage()
  await dialog.getByLabel('Authorization password').fill('Fictional Quest 2026!')
  await dialog.getByRole('button', { name: 'Install and authorize' }).click()
  assert.equal((await acceptedPackage).id, 'sample')
  console.log('package approval, password refusal and retry passed')
  await until(
    async () =>
      fetch(previewUrl).then(
        () => false,
        () => true,
      ),
    'preview retired',
  )
  await until(() => ext('list', '--skills').some((x) => x.id === 'inspector'), 'live registration')
  await open(path)
  await inspector.getByText('Character Two').waitFor()
  await input.fill('Knight HP 900')
  await inspector.getByRole('button', { name: 'Save' }).click()
  await until(
    () => fs.readFileSync(join(game, path, 'index.md'), 'utf8') === 'Knight HP 900',
    'save',
  )
  await until(() => events.includes('HP 900'), 'game process received edit')
  assert.equal(await inspector.getByRole('meter').evaluate((node) => node.value), 900)
  console.log('deployed and updated running game')
  assert.match(cli('extension', 'skill', 'canvas'), /\.cx/)
  const guide = cli('extension', 'skill', 'canvas/references/views.md')
  const [canvas, board] = Array.from(guide.matchAll(/```json\n(.+)\n/g), (m) => JSON.parse(m[1]))
  const doc = 'battle.cx'
  fs.mkdirSync(join(game, doc))
  write(doc + '/index.json', { version:1, canvas, board, project:{
    id: 'combat',
    title: 'Combat',
    type: 'canvas',

    views: ['canvas', 'board'],
  }})
  fs.mkdirSync(join(game,doc,'Proposal.mx'))
  write(doc + '/Proposal.mx/en.md','# Proposal')
  write(doc + '/index.mdx', '# Battle notes\n\nDefense 4\n')
  const uri = 'studio://file' + game + '/' + doc + '/index.mdx#L3'
  assert.equal(ext('resolve', doc).skill, 'canvas')
  assert.equal(ext('resolve', uri).uri, uri)
  assert.equal(ext('resolve', uri).skill, 'canvas')
  const read = JSON.parse(cli('file', 'read', uri, '--json'))
  execFileSync('studio', ['file', 'write', uri, '--revision', read.revision], {
    ...opts,
    input: 'Defense 6',
  })
  assert.equal(
    fs.readFileSync(join(game, doc + '/index.mdx'), 'utf8'),
    '# Battle notes\n\nDefense 6\n',
  )
  assert.throws(() =>
    execFileSync('studio', ['file', 'write', uri, '--revision', read.revision], {
      ...opts,
      input: 'Defense 8',
      stdio: 'pipe',
    }),
  )
  await open(doc)
  await until(async () => {
    for (const f of page.frames())
      if (
        await f
          .getByText('Defense 6', { exact: true })
          .count()
          .catch(() => 0)
      )
        return true
  }, 'CX content')
  console.log('CX selection, conflict and rendering passed')
  await layout.getByRole('button', { name: 'Settings', exact: true }).click()
  await layout.getByRole('button', { name: 'Workbench', exact: true }).click()
  const toggle = async (name) => {
    const control = layout.getByRole('switch', { name, exact: true })
    const previous = await control.isChecked()
    await control.click()
    const dialog = layout.getByRole('alertdialog')
    await dialog.getByText('Apply', { exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    await until(async () => (await control.isChecked()) !== previous, 'Guide state did not refresh')
  }
  await toggle('Infinite canvas')
  assert.match(agents(), /skill canvas/)
  await toggle('Infinite canvas')
  assert(!agents().includes('skill canvas'))
  await toggle('inspector')
  assert.match(agents(), /skill inspector/)
  console.log('skill toggles passed')
  await page.goto('about:blank')
  await stop(server)
  const time = fs.statSync(join(game, 'AGENTS.md')).mtimeMs
  server = tty(['.'])
  base = await url(server)
  assert(!server.log.includes('[y/N]'))
  assert.equal(fs.statSync(join(game, 'AGENTS.md')).mtimeMs, time)
  await open(path)
  await inspector.getByText('Character Two').waitFor()
  const alt = tty(['.'], other, 'n')
  await url(alt)
  assert(!fs.existsSync(join(other, 'AGENTS.md')))
  assert(
    !JSON.parse(
      execFileSync('studio', ['extension', 'list', '--skills', '--json'], { ...opts, cwd: other }),
    ).some((x) => x.id === 'inspector'),
  )
  await stop(alt)
  const again = tty(['.'], other)
  await url(again)
  assert(!again.log.includes('[y/N]'))
  const invoke = (args, cwd, input) =>
    execFileSync('studio', args, { ...opts, cwd, input, stdio: 'pipe' })
  const request = ['extension', 'call', 'canvas', 'create-project', '--stdin', '--json']
  const project = 'Trial.cx'
  const body = JSON.stringify({project})
  assert(JSON.parse(invoke(request, other, body)).revision)
  const verify = {
    method:'tools/call',
    params:{name:'studio.call',arguments:{id:'canvas.verify-resource', payload:{project}}},
  }
  const batch = [{method:'initialize',params:{}},verify,verify]
  const answers = invoke(['mcp'], other, batch.map((msg,id) =>
    JSON.stringify({...msg,id,jsonrpc:'2.0'})).join('\n')+'\n').trim().split('\n')
    .map(line => JSON.parse(line).result?.content?.[0].text)
  assert(JSON.parse(answers[1]).valid)
  assert(JSON.parse(answers[2]).valid)
  await stop(again)
  const terminal = join(root,'terminal')
  fs.mkdirSync(terminal)
  const consoleOnly = tty(['.'],terminal,'D')
  await url(consoleOnly)
  assert(consoleOnly.log.includes('Trust local plugin builds'))
  assert.equal(JSON.parse(invoke(['status','--json'],terminal)).clients,0)
  const created = JSON.parse(invoke(['extension','create','console-kit','--json'],terminal))
  execFileSync('npm',['install','--ignore-scripts'],{...opts,cwd:created.source})
  for (const round of [1,2]) {
    fs.appendFileSync(join(created.source,'index.tsx'),'\n// iteration '+round+'\n')
    assert.equal(JSON.parse(invoke(['extension','deploy','console-kit','--json'],terminal)).id,'console-kit')
    assert(JSON.parse(invoke(['extension','info','console-kit','--local','--json'],terminal)).active)
  }
  assert(JSON.parse(invoke(request,terminal,body)).revision)
  await stop(consoleOnly)
  console.log('PASS one-use CLI and MCP confirmations, two deployments without a window')
  const disable = tty(['extension', 'disable', 'inspector', '--local'])
  await until(() => disable.exitCode !== null, 'disable')
  assert.equal(disable.exitCode, 0, disable.log.slice(-400))
  await until(
    () =>
      !ext('list', '--skills').some((x) => x.id === 'inspector') &&
      !agents().includes('skill inspector'),
    'removal',
  )
  assert.deepEqual(failures, [])
  console.log('PASS restart, refusal, isolation, disable, asset checks')
} finally {
  simulation?.kill()
  await browser?.close()
  for (const p of procs) await stop(p)
  fs.rmSync(root, { recursive: true, force: true })
}
