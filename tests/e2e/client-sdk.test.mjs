import { buildSync } from 'esbuild'
import { embedRuntimeScript } from '../../packages/sdk/server.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { compileArtifact } from '../../packages/cli/artifact.mjs'
import {
  clientView,
  clientSessions,
  startSession,
  launchUrl,
  navigateTo,
} from '../../packages/sdk/client.mjs'
test('independent client contributes its own view and switches authenticated sessions', async (t) => {
  const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'alternate-ui-')),
    previous = process.env.HOME
  process.env.HOME = home
  const apps = []
  let browser
  t.after(async () => {
    await browser?.close()
    apps.forEach((a) => a.close())
    process.env.HOME = previous
    fs.rmSync(home, { recursive: true, force: true })
  })
  const dir = join(home, 'src'),
    target = join(home, 'compiled')
  fs.mkdirSync(dir)
  fs.mkdirSync(target)
  fs.symlinkSync(resolve('node_modules'), join(home, 'node_modules'), 'dir')
  fs.writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({
      name: 'alternate-ui',
      version: '1.0.0',
      studio: {
        id: 'alternate-ui',
        title: 'Alternate',
        type: 'plugin',
        apiVersion: 1,
        registration: true,
        entry: 'index.tsx',
        viewBundle: 'view.js',
        services: ['clientRequest'],
        permissions: ['manage'],
      },
    }),
  )
  fs.writeFileSync(
    join(dir, 'index.tsx'),
    `import {definePlugin,useStudio,StudioEmbed,useWorkbenchPopover} from '@studio/sdk/react'
 import {useEffect,useState} from 'react'
 import {WorkbenchPopover,Modal,ConfirmDialog,Button} from '@studio/ui'
 function Panel(){
   const [edit,set]=useState(false),[ask,confirm]=useState(false)
   return <WorkbenchPopover command="alternate-ui.panel" label="Panel">{close=><>
     <Button onClick={()=>set(true)}>Edit sample</Button>
     {edit&&<Modal open title="Draft" onOpenChange={set}>
       <Button onClick={()=>confirm(true)}>Review</Button>
       {ask&&<ConfirmDialog title="Apply draft" confirm="Apply" onCancel={()=>confirm(false)} onConfirm={close}/>}
     </Modal>}
   </>}</WorkbenchPopover>
 }
 function Go(){const s=useStudio(),open=useWorkbenchPopover('alternate-ui.panel')
 useEffect(()=>{s.notice('Alternate ready','success')},[])
 return <><StudioEmbed environment title="Independent app" capabilities={['choose','notice','confirm']} origin="https://app.invalid" referrerPolicy="no-referrer"
 style={{position:'absolute',inset:0,width:120,height:26,border:'1px solid',transform:'scale(.85)',transformOrigin:'0 0'}}
 src="https://app.invalid/palette"/>
 <button onClick={e=>open(e.currentTarget)}>Panel</button>
 <button onClick={async()=>{
   const data=await s.api('clientRequest',{action:'watch'})
   if(data.ok && await s.api('clientRequest',{watch:true,version:'v1'}))await s.api('clientRequest',{action:'next',navigate:true})
 }}>Next folder</button></>}
 export default definePlugin([{slot:'layout.client',surface:'button',width:180,id:'alternate-ui',view:Go},{slot:'layout.overlay',surface:'overlay',id:'panel',view:Panel}])`,
  )
  await compileArtifact(dir, target, undefined, { sdk: resolve('dist/plugin-sdk') })
  const client = {
    id: 'alternate',
    view: clientView(target),
    watch(version) {
      return version === 'v1'
    },
    request(context, message) {
      if (message.action === 'watch') return { ok: true }
      assert.equal(message.action, 'next')
      return navigateTo(
        apps.find((a) => a.port !== context.port),
        context,
      )
    },
  }
  for (const name of ['alpha', 'beta']) {
    const root = join(home, name)
    fs.mkdirSync(root)
    apps.push(await startSession(client, { root }))
  }
  assert.equal((await clientSessions('alternate')).length, 2)
  assert.equal((await clientSessions('another')).length, 0)
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  page.setDefaultTimeout(12000)
  const mismatches = []
  page.on('console', (message) => {
    if (message.text().includes('target origin provided')) mismatches.push(message.text())
  })
  const sdk = embedRuntimeScript()
  assert.doesNotMatch(sdk, /<\/script/i)
  // One unchanged UI application, with no workbench context or frame messaging.
  const picker = buildSync({
    stdin: {
      resolveDir: process.cwd(),
      loader: 'jsx',
      contents: `
      import React, {useState} from 'react'
      import {createRoot} from 'react-dom/client'
      import {Button, MoreMenu, OverlayHost} from '@studio/ui'
      function Picker() {
        const [value, set] = useState('Pick')
        return <><OverlayHost/><MoreMenu label="Colors" trigger={<Button>{value}</Button>}
          items={['Red','Blue'].map((title, i) => ({title,run:()=>set(String(i))}))}/></>
      }
      createRoot(document.getElementById('app')).render(<Picker/>)
    `,
    },
    alias: { '@studio/ui': resolve('dist/plugin-sdk/ui.js') },
    bundle: true,
    write: false,
    minify: true,
    external: ['/monaco/monaco.js'],
  }).outputFiles[0].text
  await page.route('https://app.invalid/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<script>${sdk}</script><body style="margin:0"><iframe
      data-studio-origin="https://child.invalid" data-studio-environment
      data-studio-capabilities="notice confirm choose hint"
      src="https://child.invalid/picker" style="border:0;width:110px;height:25px"></iframe></body>`,
    }),
  )
  await page.route('https://child.invalid/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<body style="margin:0"><div id="app"></div><script>${sdk}</script>
        <script>window.ui = window.studioEmbed.ui</script><script src="/ui.js"></script></body>`,
    }),
  )
  await page.route('https://child.invalid/ui.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: picker }),
  )
  await page.goto('https://child.invalid/picker')
  assert.equal(await page.evaluate(() => window.studioEmbed.state.available), false)
  await page.getByRole('button', { name: 'Pick' }).click()
  await page.getByRole('menuitem', { name: 'Blue' }).click()
  await page.getByRole('button', { name: '1' }).waitFor()
  await page.evaluate(() => window.ui.notice('Local notice'))
  await page.getByText('Local notice', { exact: true }).first().waitFor()
  await page.goto(await launchUrl(apps[0]))
  const layout = page.frameLocator('iframe[data-plugin=layout]')
  const next = layout
    .frameLocator('iframe[data-plugin=alternate-ui][data-surface=button]')
    .getByText('Next folder')
  const clientFrame = layout.frameLocator('iframe[data-plugin=alternate-ui][data-surface=button]')
  const nested = clientFrame.frameLocator('iframe[title="Independent app"]').frameLocator('iframe')
  const pick = nested.getByRole('button', { name: 'Pick' })
  await pick.waitFor()
  const appFrame = await (await pick.elementHandle()).ownerFrame()
  await appFrame.waitForFunction(() => window.studioEmbed.state.available)
  const state = await appFrame.evaluate(() => window.studioEmbed.state)
  assert.deepEqual(state.capabilities.slice().sort(), ['choose', 'confirm', 'notice'])
  assert(['light', 'dark'].includes(state.theme))
  await pick.click()
  const menu = layout.getByRole('dialog', { name: 'Colors' })
  await menu.waitFor()
  const anchor = await pick.boundingBox()
  const bounds = await menu.boundingBox()
  assert(Math.abs(bounds.x - anchor.x) < 3 && Math.abs(bounds.y - anchor.y - anchor.height - 6) < 3)
  await clientFrame.locator('iframe').evaluate((el) => (el.style.left = '22px'))
  await menu.evaluate(async (el, origin) => {
    for (let n = 0; n < 40 && Math.abs(el.getBoundingClientRect().left - origin - 22) > 2; n++)
      await new Promise(requestAnimationFrame)
  }, bounds.x)
  assert(Math.abs((await menu.boundingBox()).x - bounds.x - 22) < 3)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await nested.getByText('1', { exact: true }).waitFor()
  await appFrame.evaluate(() => {
    window.answer = window.ui.confirm('Continue preview?')
    window.second = window.ui.confirm('Queued decision')
  })
  const prompt = layout.getByRole('alertdialog').filter({ hasText: 'Continue preview?' })
  await prompt.waitFor()
  assert.equal(await layout.getByText('Queued decision').count(), 0)
  await page.keyboard.press('Escape')
  assert.equal(await appFrame.evaluate(() => window.answer), false)
  const second = layout.getByRole('alertdialog').filter({ hasText: 'Queued decision' })
  await second.getByRole('button', { name: 'Confirm', exact: true }).click()
  assert.equal(await appFrame.evaluate(() => window.second), true)
  assert.equal(
    await appFrame.evaluate(() =>
      window.ui
        .hint(document.body, 'Unavailable', new AbortController().signal)
        .catch((e) => e.message),
    ),
    'PERMISSION_DENIED',
  )
  const child = clientFrame.frameLocator('iframe[title="Independent app"]').locator('iframe')
  await child.evaluate((el) => (el.dataset.studioCapabilities = 'notice'))
  await appFrame.waitForFunction(() => window.studioEmbed.state.capabilities.join() === 'notice')
  assert.equal(
    await appFrame.evaluate(() => window.ui.confirm('Denied').catch((e) => e.message)),
    'PERMISSION_DENIED',
  )
  await child.evaluate((el) => (el.dataset.studioCapabilities = 'confirm notice'))
  await appFrame.waitForFunction(() => window.studioEmbed.state.capabilities.includes('confirm'))
  await appFrame.evaluate(() => window.ui.notice('Embedded ready'))
  await layout.locator('.toast').filter({ hasText: 'Embedded ready' }).waitFor()
  await appFrame.evaluate(() => {
    window.answer = window.ui.confirm('Cancel on unload')
  })
  await layout.getByText('Cancel on unload').waitFor()
  await clientFrame.locator('iframe').evaluate((el) => {
    el.srcdoc = ''
    el.style.pointerEvents = 'none'
  })
  await layout.getByText('Cancel on unload').waitFor({ state: 'hidden' })
  assert.deepEqual(mismatches, [])
  const panel = layout.frameLocator('iframe[data-plugin=alternate-ui][data-surface=overlay]')
  await clientFrame.getByText('Panel').click()
  await panel.getByText('Edit sample').click()
  await panel.getByText('Review').click()
  await panel.getByRole('alertdialog').waitFor()
  await page.keyboard.press('Escape')
  await panel.getByRole('alertdialog').waitFor({ state: 'hidden' })
  await panel.getByText('Review').and(panel.locator(':focus')).waitFor()
  await page.keyboard.press('Escape')
  await panel.getByText('Review').waitFor({ state: 'hidden' })
  await panel.getByText('Edit sample').and(panel.locator(':focus')).waitFor()
  await page.keyboard.press('Escape')
  await panel.getByText('Edit sample').waitFor({ state: 'hidden' })
  for (const destination of [apps[1], apps[0]]) {
    if (destination === apps[0])
      await layout
        .locator('.toast[data-tone=success]')
        .filter({ hasText: 'Alternate ready' })
        .waitFor()
    await clientFrame.locator('iframe').evaluate((el) => (el.style.pointerEvents = 'none'))
    await next.click()
    await page.waitForURL((url) => url.origin === destination.url)
    await next.waitFor()
    assert.equal(await layout.locator('iframe[data-plugin=launcher-ui]').count(), 0)
  }
})
