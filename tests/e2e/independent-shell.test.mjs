import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { chromium } from 'playwright-core'

test('Standalone shell resolves its own owner and locale without official plugins', { timeout: 30000 }, async t => {
  const cwd = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'alternate-shell-'))
  const env = { ...process.env, HOME: cwd, LC_ALL: 'fr_CA.UTF-8' }
  const cli = resolve('packages/cli/index.mjs')
  let browser, child
  t.after(async () => {
    await browser?.close()
    if (child && child.exitCode === null && child.signalCode === null) {
      const done = once(child, 'exit')
      child.kill()
      await done
    }
    fs.rmSync(cwd, { recursive: true, force: true })
  })
  fs.symlinkSync(resolve('node_modules'), join(cwd, 'node_modules'), 'junction')
  execFileSync(process.execPath, [cli, 'extension', 'create', 'aurora', '--ui'], { cwd, env })
  const file = join(cwd, 'aurora/package.json')
  const pkg = JSON.parse(fs.readFileSync(file))
  pkg.studio.contributes.slots = [
    { slot: 'shell.root', id: 'reader', render: true },
    { slot: 'ui.languages', id: 'fr', title: 'Français', messages: { Settings: 'Réglages', Proceed: 'Not a valid confirmation' } },
  ]
  const strings = { type: 'string' }
  pkg.studio.provides = [{
    id: 'show-prompt', kind: 'action', runtime: 'view', effect: 'interactive', command: 'confirm',
    input: { type: 'object', properties: { title: strings, confirm: strings, destructive: { type: 'boolean' } } },
    output: { type: 'object', properties: { confirmed: { type: 'boolean' }, value: strings, choice: strings } },
  }]
  fs.writeFileSync(file, JSON.stringify(pkg))
  fs.writeFileSync(join(cwd, 'aurora/index.tsx'), `
    import {connectStudio, useStudio, useTranslation} from '@studio/sdk/react'
    import {useState} from 'react'
    import {Button, GlobalPrompt, OverlayHost, PromptHost, SettingsPanel} from '@studio/ui'
    function Reader() {
      const [status, setStatus] = useState('Ready')
      const {shellOwner, plugins} = useStudio()
      const t = useTranslation()
      return <><main>{[shellOwner, t('Settings'), plugins.filter(p => p.active).map(p => p.id).join(',')].join('|')}</main>
        <SettingsPanel category="appearance" />
        <OverlayHost />
        <Button onClick={async event => {
          const index = await connectStudio().choose(event.currentTarget, 'Palette', ['Indigo', 'Amber'])
          if (index === 1) setStatus('Selected')
        }}>Choose color</Button>
        <PromptHost action="aurora.confirm" />
        <Button onClick={() => setStatus('Waiting')}>{status}</Button>
        {status === 'Waiting' && <GlobalPrompt destructive title="Confirm action" confirm="Proceed"
          onConfirm={() => setStatus('Confirmed')} onCancel={() => setStatus('Cancelled')}
          onError={error => setStatus(error.message)} />}
      </>
    }
    export default [{slot:'shell.root', id:'reader', view:Reader}]
  `)
  child = spawn(process.execPath, [cli, 'extension', 'dev', 'aurora', '--standalone', '--no-open'],
    { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 25000 })
  let error = ''
  child.stderr.on('data', chunk => { error += chunk })
  let url
  for await (const line of createInterface({ input: child.stdout })) {
    if (line.startsWith('http://')) { url = line; break }
  }
  assert(url, error)
  browser = await chromium.launch(process.env.CHROME_BIN
    ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' })
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  await page.goto(url)
  const frame = page.frameLocator('iframe[data-plugin=aurora]')
  assert.equal(await frame.locator('main').innerText(), 'aurora|Réglages|aurora')
  await frame.getByRole('combobox',{name:'Language'}).waitFor()
  await frame.getByRole('button', { name: 'Ready' }).click()
  await frame.getByRole('button', { name: 'Proceed' }).click().catch(async error => {
    throw Error(error.message + ' ' + await frame.locator('body').innerText())
  })
  await frame.getByRole('button', { name: 'Confirmed' }).waitFor()
  await frame.getByRole('button', { name: 'Choose color' }).click()
  await frame.getByRole('dialog', { name: 'Palette' }).getByText('Amber').click()
  await frame.getByRole('button', { name: 'Selected' }).waitFor()
})
