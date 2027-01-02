import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { spawn, spawnSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import { seed } from '../fixtures/authorization.mjs'
import { developmentTrust } from '../../packages/services/development-trust.mjs'

const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'brief-'))
const cwd = join(temp, 'Editorial team')
const home = join(temp, 'home')
const env = {
  ...process.env,
  HOME: home,
  TMPDIR: temp,
  LANG: 'en_US.UTF-8',
  npm_config_cache: join(temp, 'cache'),
}
const cli = resolve('packages/cli/index.mjs')
const invoke = (...args) =>
  spawnSync(process.execPath, [cli, 'extension', ...args, '--json'], {
    cwd,
    env,
    encoding: 'utf8',
    timeout: 15000,
  })
function run(...args) {
  const result = invoke(...args)
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout)
}
function denied(...args) {
  const result = invoke(...args)
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /Review the source/)
}
let server, browser
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const exit = once(server, 'exit')
  server.kill()
  await exit
}
async function start() {
  server = spawn(process.execPath, [cli, '.', '-p', '0', '--json'], {
    cwd,
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  for await (const line of createInterface({ input: server.stdout }))
    return JSON.parse(line).url
  throw Error('Studio did not start')
}
try {
  fs.mkdirSync(home)
  fs.mkdirSync(cwd)
  seed(home, 'Fictional Brief 2026')
  const trust = developmentTrust(cwd, join(home, '.studio'))
  const url = await start()
  browser = await chromium.launch({ channel: 'chrome', env })
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  const layout = page.frameLocator('iframe[data-plugin=layout]')
  const button = (name) =>
    layout.getByRole('button', { name, exact: true }).first()
  await button('Preview').click()
  await layout
    .getByRole('switch', { name: 'Trust local plugin builds' })
    .click()
  await button('Apply').click()
  const password = layout.getByLabel('Authorization password', { exact: true })
  await password.fill('Fictional Brief 2026')
  await button('Continue').click()
  await password.waitFor({ state: 'hidden' })
  await layout
    .getByText('Add the workbench guide to this folder?')
    .waitFor({ state: 'hidden' })
  assert.equal(trust.current().mode, 'develop')
  const { source } = run('create', 'brief', '--tab')
  const deploy = ['deploy', './brief']
  assert.equal(run(...deploy, '--dry-run').approval, 'directory')
  assert.equal(run(...deploy).id, 'brief')
  assert(!fs.existsSync(join(source, 'node_modules')))
  const tab = layout.frameLocator('iframe[data-plugin=brief]:visible')
  async function inspect(heading) {
    await page.reload()
    await layout.getByText('brief', { exact: true }).first().click()
    await tab.getByRole('heading', { name: heading, exact: true }).waitFor()
    assert.equal(
      await layout
        .getByLabel('Authorization password', { exact: true })
        .count(),
      0,
    )
  }
  await inspect('brief')
  const entry = join(source, 'index.ts')
  const initial = fs.readFileSync(entry, 'utf8')
  fs.writeFileSync(entry, 'export default [')
  assert.equal(invoke(...deploy).status, 1)
  await inspect('brief')
  const file = join(source, 'package.json')
  const pkg = JSON.parse(fs.readFileSync(file))
  pkg.studio.permissions = ['read']
  pkg.studio.services = ['read', 'watch']
  fs.writeFileSync(file, JSON.stringify(pkg))
  const report = join(cwd, 'daily.md')
  fs.writeFileSync(report, 'Review rough cut · 00:04')
  fs.writeFileSync(
    entry,
    initial
      .replace(
        "heading.textContent = 'brief'",
        "heading.textContent = 'Daily brief'",
      )
      .replace('mount(element)', 'mount(element, {sdk,signal})')
      .replace(
        'element.append(heading)',
        `
 const notes=document.createElement('pre')
 element.append(heading,notes)
 async function update(){
   try{
     const doc=await sdk.request<{text:string}>('read',{path:'daily.md'},signal)
     notes.textContent=doc.text
   }catch{notes.textContent='Unavailable'}
 }
 const dispose=sdk.watchFiles(update,{paths:['daily.md']})
 void update()
 return {dispose}
 `,
      ),
  )
  assert.equal(run(...deploy).id, 'brief')
  await inspect('Daily brief')
  await tab.getByText('Review rough cut · 00:04').waitFor()
  fs.writeFileSync(report, 'Approved for review')
  await tab.getByText('Approved for review').waitFor()
  // Use the same filtered file service as a normal editor while the vault is open.
  await button('Settings').click()
  await layout.getByText('Privacy', { exact: true }).last().click()
  const panel = layout.frameLocator(
    '[data-plugin=privacy][data-surface=settings]',
  )
  await panel.locator('[name=password]').fill('fixture-private-only')
  await panel.locator('[name=repeat]').fill('fixture-private-only')
  await panel.locator('[type=submit]').first().click()
  await panel.getByRole('button', { name: 'Lock', exact: true }).waitFor()
  const headers = {
    origin: url,
    'x-studio': await page.locator('meta[name=studio]').getAttribute('content'),
  }
  const api = async (op, args) => {
    const response = await fetch(new URL('/api', url), {
      method: 'POST',
      headers,
      body: JSON.stringify({ op, args }),
    })
    assert.equal(response.status, 200)
    return (await response.json()).value
  }
  const path = 'daily.md'
  const { revision } = await api('read', { path })
  const secret = 'fictional-reviewer@example.invalid'
  await api('save', { path, text: 'Review by ' + secret, revision })
  const masked = (await api('read', { path })).text
  assert(masked.includes('⟦privacy:') && !masked.includes(secret))
  await page.keyboard.press('Escape')
  await tab.getByText(masked, { exact: true }).waitFor()
  await stop()
  await page.goto(await start())
  await inspect('Daily brief')
  fs.writeFileSync(
    entry,
    fs.readFileSync(entry, 'utf8').replace('Daily brief', 'Review desk'),
  )
  assert.equal(run(...deploy).id, 'brief')
  await inspect('Review desk')
  await tab.getByText(masked, { exact: true }).waitFor()
  const clip = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const ctx = c.getContext('2d')
    const stream = c.captureStream(10)
    const recorder = new MediaRecorder(stream, {
      mimeType: 'video/webm;codecs=vp8',
    })
    const chunks = []
    recorder.ondataavailable = (e) => chunks.push(e.data)
    const stopped = new Promise((resolve) => (recorder.onstop = resolve))
    recorder.start()
    for (let frame = 0; frame < 6; frame++) {
      ctx.fillStyle = '#164855'
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.fillStyle = '#fff'
      ctx.fillText('Review frame ' + frame, 80, 90)
      await new Promise((resolve) => setTimeout(resolve, 110))
    }
    recorder.stop()
    await stopped
    stream.getTracks().forEach((track) => track.stop())
    return [...new Uint8Array(await new Blob(chunks).arrayBuffer())]
  })
  fs.writeFileSync(join(cwd, 'rough cut.webm'), Buffer.from(clip))
  await layout.getByText('Explorer', { exact: true }).first().click()
  const explorer = layout.frameLocator('iframe[data-plugin=explorer]:visible')
  await explorer
    .getByRole('treeitem', { name: 'rough cut.webm', exact: true })
    .click()
  const video = explorer
    .frameLocator('iframe[data-plugin=files]:visible')
    .locator('video')
  await video.waitFor()
  assert.equal(
    await video.evaluate(async (v) => {
      v.muted = true
      await v.play()
      v.pause()
      return v.videoWidth
    }),
    320,
  )
  pkg.studio.permissions.push('manage')
  fs.writeFileSync(file, JSON.stringify(pkg))
  assert.equal(run(...deploy, '--dry-run').approval, 'review')
  denied(...deploy)
  pkg.studio.permissions.pop()
  fs.writeFileSync(file, JSON.stringify(pkg))
  fs.cpSync(source, join(temp, 'outside'), { recursive: true })
  denied('deploy', '../outside')
  const revoke = spawnSync(process.execPath,[cli,'trust','revoke','.'],{cwd,env,encoding:'utf8'})
  assert.equal(revoke.status,0,revoke.stderr)
  assert.equal(trust.current().mode,'ask')
  assert.equal(run(...deploy, '--dry-run').approval, 'review')
  denied(...deploy)
  await inspect('Review desk')
  assert.deepEqual(errors, [])
  console.log(
    'First run, failed build, live report, restart, update, privilege escalation, scope and revocation passed',
  )
} finally {
  await browser?.close()
  await stop()
  fs.rmSync(temp, { recursive: true, force: true })
}
