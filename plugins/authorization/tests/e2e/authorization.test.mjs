import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { main } from '../../../../packages/cli/main.mjs'
import { seed } from '../../../../tests/fixtures/authorization.mjs'
import { verify, capabilities } from '../../../../plugins/authorization/server.mjs'

test(
  'Workbench changes a separate authorization password only after current authentication',
  { timeout: 50000 },
  async (t) => {
    const old = process.env.HOME
    const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'auth-ui-'))
    process.env.HOME = home
    const root = join(home, 'project')
    fs.mkdirSync(root)
    let browser, app
    t.after(async () => {
      await browser?.close()
      app?.server.close()
      app?.server.closeAllConnections()
      process.env.HOME = old
      fs.rmSync(home, { recursive: true, force: true })
    })
    const before = 'Previous password 6321'
    const after = 'Different password 6710'
    seed(home, before)
    app = await main([root, '-p', '0', '--no-open'])
    browser = await chromium.launch({ channel: 'chrome' })
    const page = await browser.newPage({ locale: 'en-US' })
    page.setDefaultTimeout(8000)
    await page.goto(app.url + '/#dashboard')
    const layout = page.frameLocator('iframe[data-plugin=layout]')
    await layout.getByRole('button', { name: 'Settings', exact: true }).click()
    await layout.getByRole('button', { name: 'Workbench', exact: true }).first().click()
    const change = layout.getByRole('button', { name: 'Reconfigure', exact: true })
    const dialog = layout.getByRole('dialog').filter({ hasText: 'Change authentication method' }).last()
    const confirm = () => dialog.getByRole('button', { name: 'Continue', exact: true }).click()
    const current = () => dialog.getByLabel('Authorization password', { exact: true })
    await change.click()
    await current().fill('invalid')
    await confirm()
    await dialog.waitFor({ state: 'hidden' })
    await change.click()
    await current().fill(before)
    await confirm()
    await dialog.getByLabel('New authorization password', { exact: true }).fill(after)
    await dialog.getByLabel('Repeat authorization password', { exact: true }).fill(after)
    await confirm()
    await dialog.waitFor({ state: 'hidden' })
    const capability = await capabilities({ forVerification: true })
    const check = (password) =>
      verify({ capability, digest: 'dummy', challenge: 'test', prompt: async () => password })
    await assert.rejects(check(before))
    assert.equal((await check(after)).challenge, 'test')
    assert(!fs.existsSync(join(home, '.studio/privacy/vault/vault.json')))
    const { developmentTrust } = await import('../../../../packages/services/development-trust.mjs')
    const trust = developmentTrust(root)
    const toggle = layout.getByLabel('Trust local plugin builds', { exact: true }).first()
    const apply = layout.getByRole('button', { name: 'Apply', exact: true }).first()
    await toggle.click()
    await apply.click()
    const password = layout.getByLabel('Authorization password', { exact: true })
    await password.fill(after)
    assert.equal(trust.current().mode, 'ask')
    await layout.getByRole('button', { name: 'Continue', exact: true }).click()
    await password.waitFor({ state: 'hidden' })
    for (let i = 0; i < 50 && trust.current().mode !== 'develop'; i++)
      await new Promise((resolve) => setTimeout(resolve, 50))
    assert.equal(trust.current().mode, 'develop')
  },
)

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

test(
  'npm external verifier owns settings with a separate confirmation and no credential field',
  { timeout: 45000 },
  async (t) => {
    const old = process.env.HOME
    const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'external-review-'))
    process.env.HOME = home
    const root = join(home, 'project'),
      folder = join(home, 'external'),
      global = join(home, '.studio')
    fs.mkdirSync(root)
    fs.mkdirSync(folder)
    let browser, app
    t.after(async () => {
      await browser?.close()
      app?.server.close()
      app?.server.closeAllConnections()
      process.env.HOME = old
      fs.rmSync(home, { recursive: true, force: true })
    })
    seed(home)
    const manifest = JSON.parse(fs.readFileSync('examples/npm/keygate/package.json'))
    manifest.name = 'studio-fixture-external'
    manifest.studio.id = 'test-token'
    fs.writeFileSync(join(folder, 'package.json'), JSON.stringify(manifest))
    fs.writeFileSync(
      join(folder, 'server.mjs'),
      `
   import {writeFileSync} from 'node:fs'
   import {join} from 'node:path'
   import {homedir} from 'node:os'
   export function capabilities(){
     return {method:'fixture',interaction:'external',available:true,methods:[{id:'other',title:'Fixture token',available:true}]}
   }
   export function verify({action,challenge,digest,method,valid}){
     valid()
     if(action!=='authorization.change'||method!=='other')throw Error('Wrong action')
     writeFileSync(join(homedir(),'verified'),method,{flag:'wx'})
     return {challenge,digest}
   }
 `,
    )
    const run = promisify(execFile)
    const tar = (
      await run('npm', ['pack', '--silent', '--offline', '--ignore-scripts', folder], { cwd: global })
    ).stdout.trim()
    await run('npm', ['install', '--no-audit', '--offline', '--ignore-scripts', './' + tar], {
      cwd: global,
    })
    await run(
      process.execPath,
      [
        '--import',
        join(process.cwd(), 'tests/fixtures/host-terminal.mjs'),
        join(process.cwd(), 'packages/cli/index.mjs'),
        'host',
        'use',
        manifest.name,
      ],
      { cwd: root },
    )
    app = await main([root, '--no-open', '-p', '0'])
    browser = await chromium.launch({ channel: 'chrome' })
    const page = await browser.newPage({ locale: 'en-US', viewport: { width: 720, height: 740 } })
    page.setDefaultTimeout(9000)
    await page.goto(app.url + '/#dashboard')
    const layout = page.frameLocator('iframe[data-plugin=layout]')
    await layout.getByRole('button', { name: 'Settings', exact: true }).click()
    await layout.getByRole('button', { name: 'Workbench', exact: true }).first().click()
    await layout.getByText('test-token', { exact: true }).first().waitFor()
    const change = layout.getByRole('button', { name: 'Use this method', exact: true })
    const dialog = layout.getByRole('dialog').filter({ hasText: 'Change authentication method' }).last()
    await change.click()
    await dialog.waitFor()
    assert.equal(await dialog.locator('input').count(), 0)
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    assert(!fs.existsSync(join(home, 'verified')))
    await change.click()
    await dialog.getByRole('button', { name: 'Continue', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(fs.readFileSync(join(home, 'verified'), 'utf8'), 'other')
  },
)
