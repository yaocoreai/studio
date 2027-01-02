import test from 'node:test'
import { generateKeyPairSync } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'

test('MDX renders project Three.js pixels, switches material and reloads its TSX dependency', (t) =>
  render(t, false))
if (
  process.env.STUDIO_TEST_RELEASE ||
  (fs.existsSync('dist/distribution.json') && fs.existsSync('tools/build.mjs'))
)
  test('The default preset signs, verifies and renders through the public distribution CLI', (t) =>
    render(t, true))
async function render(t, signed) {
  const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-render-'))
  const previous = process.env.HOME
  process.env.HOME = temp
  t.after(() => {
    if (previous === undefined) delete process.env.HOME
    else process.env.HOME = previous
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const root = join(temp, 'work'),
    project = join(root, 'Three.cx')
  fs.cpSync('examples/three.cx', project, { recursive: true })
  fs.appendFileSync(
    join(project, 'index.mdx'),
    [
      '',
      '```ts live',
      "import {Vector3} from 'three'",
      'const length: number = new Vector3(3,4,0).length()',
      "document.getElementById('root').textContent = 'Length ' + length",
      '```',
      '',
    ].join('\n'),
  )
  const modules = resolve(process.env.STUDIO_TEST_MODULES || 'node_modules')
  for (const name of ['three', 'react', 'react-dom', 'scheduler']) {
    fs.cpSync(join(modules, name), join(root, 'node_modules', name), { recursive: true })
  }
  const revision = JSON.parse(
    fs.readFileSync(join(root, 'node_modules/three/package.json')),
  ).version.split('.')[1]
  const app = signed ? await startRelease(t, temp, root) : await startLocal(t)
  async function startLocal(t) {
    const { environment } = await import('../../packages/services/environment.mjs')
    const { serve } = await import('../../packages/server/index.mjs')
    const { hash } = await import('../../packages/services/files.mjs')
    const opts = { base: process.cwd(), root, home: join(root, '.studio') }

    const env = environment(opts)
    const app = await serve(opts, env, 0, true)
    t.after(() => {
      app.server.closeAllConnections()
      app.server.close()
    })
    return app
  }
  const browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 } })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(app.url + '/#explorer')
  const ws = page
    .frameLocator('[data-plugin="layout"]')
    .frameLocator('[data-plugin="explorer"][data-surface="page"]')
  await ws.getByRole('treeitem', { name: 'Three.cx', exact: true }).locator('.tree-name').click()
  const frame = ws
    .frameLocator('[data-plugin="canvas"][data-surface="page"]:visible')
    .frameLocator('[data-note="0"] iframe[data-plugin="files"]:visible')
    .frameLocator('[data-plugin="mdx"]')
  const doc = frame.frameLocator('iframe[sandbox~="allow-scripts"]')
  async function color(warm) {
    await doc.locator('canvas').evaluate(
      (el, warm) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('WebGL canvas did not repaint')), 8000)
          const start = performance.now()
          const pixel = new Uint8Array(4)
          const gl = el.getContext('webgl2')
          if (!gl) return reject(Error('WebGL2 unavailable'))
          function check() {
            gl.readPixels(200, 120, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
            if (warm ? pixel[0] > 210 && pixel[2] < 125 : pixel[2] > 200 && pixel[0] < 90)
              return clearTimeout(timer), resolve()
            if (performance.now() - start > 5000)
              return reject(Error('Unexpected pixel ' + pixel.join(',')))
            requestAnimationFrame(check)
          }
          check()
        }),
      warm,
    )
  }
  try {
    await doc.getByText('Three.js · r' + revision).waitFor({timeout:30000})
    assert.equal(await frame.getByRole('status').count(), 0)
    await color(false)
    assert.equal(
      await doc.locator('canvas').evaluate((el) => getComputedStyle(el).borderRadius),
      '12px',
    )
    await doc.frameLocator('iframe[title="live:1"]').getByText('Length 5').waitFor()
    await doc.getByText('Switch to orange').click()
    await color(true)
    const path = join(project, 'Scene.tsx'),
      source = fs.readFileSync(path, 'utf8')
    fs.writeFileSync(path, 'export default function Broken( {')
    await frame.getByRole('alert').waitFor()
    await color(true)
    fs.writeFileSync(path, source.replace('Switch to orange', 'Updated'))
    await doc.getByText('Updated').waitFor()
    assert.equal(await frame.getByRole('alert').count(), 0)
    assert.equal(await frame.getByRole('status').count(), 0)
    await color(false)
    assert.equal(fs.readFileSync(join(project,'index.json'),'utf8'),fs.readFileSync('examples/three.cx/index.json','utf8'))
    assert.deepEqual(errors, [])
  } catch (error) {
    console.log(
      errors.slice(-3),
      await frame
        .locator('body')
        .innerText({ timeout: 1000 })
        .catch(() => ''),
    )
    throw error
  }
}
async function startRelease(t, temp, root) {
  const keys = generateKeyPairSync('ed25519')
  const privateKey = join(temp, 'sign.pem'),
    publicKey = join(temp, 'public.pem')
  fs.writeFileSync(privateKey, keys.privateKey.export({ type: 'pkcs8', format: 'pem' }))
  fs.writeFileSync(publicKey, keys.publicKey.export({ type: 'spki', format: 'pem' }))
  const dir = process.env.STUDIO_TEST_RELEASE || join(temp, 'release')
  const cli = resolve(process.env.STUDIO_PUBLIC_KIT || '.', 'packages/cli/index.mjs')
  const run = (...args) =>
    execFileSync(process.execPath, [cli, 'distribution', ...args], { encoding: 'utf8' })
  if (process.env.STUDIO_TEST_RELEASE) fs.copyFileSync(process.env.STUDIO_TEST_KEY, publicKey)
  else run('build', 'dist/distribution.json', '--sign-key', privateKey, '--output', dir)
  assert.deepEqual(JSON.parse(run('verify', dir, '--public-key', publicKey, '--json')).roots, ['layout:layout'])
  const runtime = join(dir, 'runtime')
  const worker = spawn(
    join(runtime, 'node'),
    [
      join(runtime, 'packages/cli/index.mjs'),
      'distribution',
      'run',
      dir,
      '--public-key',
      publicKey,
      '--no-open',
      '-w',
      root,
    ],
    {
      cwd: temp,
      env: { HOME: temp, TMPDIR: temp, PATH: '' },
      stdio: ['ignore', 'pipe', 'inherit'],
      timeout: 45000,
    },
  )
  const done = once(worker, 'exit')
  t.after(async () => {
    worker.kill()
    await done
  })
  for await (const url of createInterface({ input: worker.stdout }))
    if (url.startsWith('http://')) return { url }
  throw Error('Product did not start')
}
