import { fork } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import fs from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixture } from '../../../../tests/fixtures/sitenera.mjs'
import { isolateStorage } from '../../../../tests/fixtures/storage-env.mjs'
import { installationRequest } from '../../../../plugins/sitenera/envelope.mjs'

test(
  'deployment survives fresh Studio processes and browser contexts',
  { timeout: 240000 },
  async (t) => {
    isolateStorage(t)
    const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-restart-'))
    const root = join(home, 'work'),
      project = join(root, 'North.sitenera')
    const siteId = '11111111-2222-4333-8444-555555555555'
    const { stage, snapshot } = fixture(t, siteId)
    fs.cpSync(stage, project, { recursive: true })
    fs.writeFileSync(
      join(project, 'project.json'),
      JSON.stringify({
        version: 3,
        name: 'North',
        theme: 'linen',
        content: 'local',
        render: 'ssg',
        cloudflare: { accountId: 'a'.repeat(32), domain: 'north.example' },
      }),
    )
    const { vault } = await import('../../../../plugins/privacy/server/vault.mjs')
    const fixtureVault = vault({
      base: process.cwd(),
      root,
      home: join(home, '.studio'),
      keyBase: home,
    })
    fixtureVault.run({ action: 'create', password: 'Fictional Vault 2026', local: true })
    fixtureVault.lock()
    const browser = await chromium.launch({ channel: 'chrome' })
    let child, page
    const close = async () => {
      if (child && child.exitCode === null && !child.signalCode) {
        const exited = once(child, 'exit')
        child.kill('SIGKILL')
        await exited
      }
      await page?.close()
    }
    t.after(async () => {
      await close()
      await browser.close()
      fs.rmSync(home, { recursive: true, force: true })
    })
    const counts = { service: 0, admin: 0, install: 0, migrate: 0, deploy: 0 }
    let id, publication, stopped, phase
    const receipts = new Set()
    const errors = []
    async function intercept(route) {
      const { op, args } = route.request().postDataJSON() ?? {}
      if (op !== 'callService') return route.continue()
      const reply = (value) => route.fulfill({ json: { value: JSON.stringify(value) } })
      const stop = () => {
        stopped()
        return route.abort()
      }
      const p = args.payload
      if (args.id === 'sitenera.cloud') {
        const { operation, role, unit, runId } = p
        if (operation === 'review')
          return reply({
            approval: phase === 'changed' ? 'changed' : 'reviewed-' + role,
            transfer: role === 'all',
          })
        if (role === 'entries') {
          assert.equal(p.approval, 'reviewed-entries')
          if (operation === 'deploy')
            return reply({
              siteId,
              conflicts: { total: 1, fields: [{ model: 'news', entry: 'story', field: 'title' }] },
            })
          const choice = JSON.parse(p.choice)
          if (choice.history) {
            assert.equal(choice.side, 'online')
            if (choice.history === 'list')
              return reply({
                comparison: {
                  history: [
                    {
                      date: '2026-01-01',
                      id: 'backup',
                      model: 'news',
                      field: 'cost',
                      kind: '@entry',
                      from: 'text',
                      to: 'number',
                    },
                  ],
                },
              })
            assert.equal(choice.id, 'backup')
            if (choice.history === 'preview')
              return reply({
                comparison: {
                  history: {
                    version: 'restore-v1',
                    current: { type: 'number' },
                    original: { type: 'text' },
                    items: [{ id: 'a', current: 12, original: '10', keep: '12', conflict: true }],
                    changed: false,
                    deleted: [],
                  },
                },
              })
            assert.equal(operation, 'resolve')
            assert.equal(choice.version, 'restore-v1')
            assert.equal(choice.backup, true)
            assert.deepEqual(choice.decisions, [{ id: 'a', mode: 'keep' }])
            return reply({ siteId, conflicts: { total: 0, fields: [] } })
          }
          if (choice.field === 'cost') {
            if (operation === 'compare')
              return reply({
                comparison: {
                  local: { type: 'text' },
                  online: { type: 'number' },
                  version: 'snapshot',
                  migration: {
                    online: {
                      from: 'text',
                      to: 'number',
                      items: [
                        { id: 'a', before: '10', after: 10 },
                        { id: 'b', before: 'unknown', needsInput: true },
                      ],
                    },
                    local: { from: 'number', to: 'text', items: [] },
                  },
                },
              })
            assert.equal(choice.mode, 'online')
            assert.equal(choice.backup, true)
            assert.equal(choice.version, 'snapshot')
            assert.deepEqual(choice.replacements, [{ id: 'b', value: 25 }])
            return reply({ siteId, conflicts: { total: 0, fields: [] } })
          }
          if (choice.entry === '@entry') {
            if (operation === 'compare')
              return reply({
                comparison: {
                  local: { type: 'text', label: 'Draft' },
                  online: { type: 'text', label: 'Live' },
                  version: 'schema',
                },
              })
            assert.equal(choice.mode, 'online')
            assert.equal(choice.version, 'schema')
            return reply({
              siteId,
              conflicts: { total: 1, fields: [{ model: 'news', entry: '@entry', field: 'cost' }] },
            })
          }
          if (choice.field === '@delete') {
            if (operation === 'compare')
              return reply({
                comparison: { local: null, online: { fields: { title: 'Keep' } }, version: 'v2' },
              })
            assert.equal(choice.mode, 'online')
            assert.equal(choice.version, 'v2')
            return reply({
              siteId,
              conflicts: { total: 1, fields: [{ model: 'news', entry: '@entry', field: 'title' }] },
            })
          }
          assert.equal(choice.field, 'title')
          if (operation === 'compare')
            return reply({ comparison: { local: 'Draft', online: 'Published', version: 'v1' } })
          assert.equal(operation, 'resolve')
          assert.equal(choice.version, 'v1')
          assert.equal(choice.mode, 'manual')
          assert.equal(choice.value, 'Combined')
          return reply({
            siteId,
            conflicts: { total: 1, fields: [{ model: 'news', entry: 'story', field: '@delete' }] },
          })
        }
        if (role === 'connect') return reply({ siteId })
        if (operation === 'seal') return reply(await installationRequest('cloud', p))
        assert.ok(runId)
        if (['unchanged', 'theme'].includes(phase)) {
          assert.notEqual(runId, id)
          assert.equal(JSON.parse(p.previous).worker, (unit ?? 'cms').padEnd(64, '0'))
          return reply({
            unchanged: true,
            ...(unit ? { completed: [unit] } : { completed: [], siteId }),
          })
        }
        id ??= runId
        assert.equal(runId, id)
        if (operation === 'advance') {
          if (!receipts.has(unit)) {
            counts[unit]++
            receipts.add(unit)
          }
          if (phase === unit) return stop()
          return reply({ completed: [unit], baseline: { worker: unit.padEnd(64, '0') } })
        }
        if (operation === 'install') {
          const data = await installationRequest('cloud', p)
          assert.equal(data.account, 'editor')
          counts.install++
          return stop()
        }
        if (!counts.install) return reply({ error: 'install' })
        if (operation === 'resume') {
          if (!receipts.has('cms')) {
            counts.migrate++
            receipts.add('cms')
          }
          if (phase === 'cms') return stop()
        }
        return reply({
          siteId,
          completed: ['migrate'],
          baseline: { worker: 'cms'.padEnd(64, '0') },
          conflicts: { total: 1, fields: [{ model: 'news', entry: 'story', field: 'title' }] },
        })
      }
      if (args.id?.contract === 'privacy.request-bearer' && args.id.version === 1) {
        const path = new URL(p.address).pathname
        const data = path.endsWith('/cms-site/read')
          ? { id: siteId, defaultLocale: 'en', supportedLocales: ['en'], snapshot }
          : { items: [], total: 0, page: 1 }
        return route.fulfill({ json: { value: { status: 200, text: JSON.stringify({ data }) } } })
      }
      if (args.id === 'sitenera.delivery') {
        const data = JSON.parse(p.data || '{}')
        if (p.operation === 'review') {
          if (data.lookup) {
            assert.equal(data.lookup, publication)
            return reply({ url: 'https://north.pages.dev', buildId: 'built' })
          }
          return reply({
            buildId: phase === 'theme' ? 'new-theme' : 'built',
            previewId: 'preview',
            files: 1,
            pages: 1,
            version: snapshot.version,
            origin: snapshot.origin,
          })
        }
        if (p.operation === 'build') {
          assert.notEqual(phase, 'unchanged')
          return phase === 'build' ? stop() : reply({ artifact: 'artifact' })
        }
        if (p.operation === 'deploy') {
          if (phase === 'theme') {
            assert.equal(data.previous, publication)
            assert.notEqual(data.publication, publication)
            counts.deploy++
            return reply({ url: 'https://theme.pages.dev' })
          }
          assert.ok(data.publication)
          publication = data.publication
          counts.deploy++
          return stop()
        }
        return reply({})
      }
      return route.continue()
    }
    for (phase of [
      'service',
      'changed',
      'admin',
      'install',
      'cms',
      'authorization',
      'build',
      'deploy',
      'receipt',
      'unchanged',
      'theme',
      'finished',
    ]) {
      const interrupted = new Promise((resolve) => {
        stopped = resolve
      })
      child = fork('tests/fixtures/sitenera-restart.mjs', [], {
        env: { ...process.env, HOME: home, TMPDIR: home },
        execArgv: [],
      })
      const [url] = await Promise.race([
        once(child, 'message'),
        once(child, 'exit').then(() => {
          throw Error('server')
        }),
      ])
      page = await browser.newPage({ viewport: { width: 1280, height: 850 } })
      page.setDefaultTimeout(16000)
      page.on('pageerror', (e) => errors.push(e.message))
      await page.route('**/api', (route) =>
        intercept(route).catch((e) => {
          if (!page.isClosed()) errors.push(e.message)
          return route.abort().catch(() => {})
        }),
      )
      await page.goto(url + '/#explorer')
      const layout = page.frameLocator('[data-plugin="layout"]')
      const explorer = layout.frameLocator('[data-plugin="explorer"][data-surface="page"]')
      const view = explorer.frameLocator('[data-plugin="sitenera"]:visible').last()
      const button = (name) => view.getByRole('button', { name, exact: true })
      await explorer.getByRole('tree').first().getByText('North.sitenera', { exact: true }).click()
      await button('Review All Workers + Pages').waitFor()
      if (phase === 'finished') {
        await button('Advanced options').click()
        await button('Connect to deployment + Pages').waitFor()
        assert.equal(await button(/Resume deployment.*Pages/).count(), 0)
        await button('Sync CMS models and entries').click()
        await button('Confirm').click()
        await button('Compare field').click()
        await button(/Confirm.*reviewed/).click()
        await view.getByText('"Published"', { exact: true }).waitFor()
        await view.getByLabel('Manual merge').fill('Combined')
        await button('Apply to both').click()
        await button('Compare entry').click()
        await button(/Confirm.*reviewed/).click()
        await button('Confirm deletion').waitFor()
        assert.equal(await button('Apply to both').count(), 0)
        await button('Restore both copies').click()
        await button('Compare definitions').click()
        await button(/Confirm.*reviewed/).click()
        await button('Keep online').click()
        await view.getByText('news / Entry field / cost', { exact: true }).waitFor()
        await button('Compare definitions').click()
        await button(/Confirm.*reviewed/).click()
        await button(/Preview conversion.*Keep online/).click()
        await view.getByText('Converted · 10', { exact: true }).waitFor()
        assert(await button('Back up and convert').isDisabled())
        const replacement = view.getByLabel(/Enter a replacement/)
        await replacement.fill('invalid')
        await button('Back up and convert').click()
        await view.getByText('Enter a valid JSON value.', { exact: true }).waitFor()
        await replacement.fill('25')
        await button('Back up and convert').click()
        await view.getByText(/Conversion complete/).waitFor()
        await button('Field migration backups').click()
        await button(/Online.*Field migration backups/).click()
        await button('Preview restore').click()
        await view.getByText('Current · 12', { exact: true }).waitFor()
        const submitRestore = button(/Restore backup.*Online/)
        assert(await submitRestore.isDisabled())
        await button('Keep current').click()
        await view.getByText('After restore · "12"', { exact: true }).waitFor()
        await submitRestore.click()
        await view.getByText(/Restored and backed up/).waitFor()
        assert.deepEqual(errors, [])
        await button('Compare definitions').waitFor({ state: 'detached' })
        break
      }
      if (['service', 'unchanged', 'theme'].includes(phase)) {
        await button('Review All Workers + Pages').click()
        await button('Publish All Workers + Pages').click()
      } else if (['deploy', 'receipt'].includes(phase)) {
        await button(/Resume deployment.*Pages/).click()
        await button('Confirm').click()
      } else {
        await button(/Resume deployment.*Review/).click()
        if (phase === 'changed') {
          await view.getByText('Project changed. Review again.', { exact: true }).waitFor()
          assert.equal(await button('Resume deployment').count(), 0)
          await close()
          continue
        }
        await button('Resume deployment').click()
      }
      if (phase === 'install') {
        await view.getByLabel('Administrator account').fill('editor')
        await view.getByLabel('Administrator name').fill('Editor')
        await view.getByLabel('Administrator password').fill('Fictional09')
        await button('Create website').click()
      }
      if (phase === 'authorization')
        await view.getByText('news / story / title', { exact: true }).waitFor()
      if (['authorization', 'build', 'deploy', 'receipt', 'unchanged', 'theme'].includes(phase)) {
        const privacy = layout.frameLocator('[data-plugin="privacy"]').last()
        await privacy.getByText('https://north.example/_/admin/', { exact: true }).waitFor()
        if (phase !== 'authorization') {
          const password = privacy.locator('[name=password]')
          await password.fill('Fictional Vault 2026')
          await password.press('Enter')
          await privacy.getByLabel('API token').fill('fictional-managed-site')
          await privacy.getByRole('button', { name: 'Allow', exact: true }).click()
        }
      }
      if (phase === 'unchanged') {
        await view.getByText(/Pages inputs are unchanged/).waitFor()
        assert.equal(await view.getByText('news / story / title', { exact: true }).count(), 0)
        await view.getByText(/Unchanged, skipped.*Service, Admin, CMS/).waitFor()
        assert.equal(counts.deploy, 1)
      } else if (phase === 'theme') {
        await view.getByText('https://theme.pages.dev', { exact: true }).waitFor()
      } else if (phase === 'receipt') {
        await view.getByText('https://north.pages.dev', { exact: true }).waitFor()
        assert.equal(await button(/Resume deployment.*Pages/).count(), 0)
      } else if (phase !== 'authorization') {
        let timer
        try {
          await Promise.race([
            interrupted,
            new Promise((_, reject) => {
              timer = setTimeout(() => reject(Error(phase + ' ' + errors.join())), 15000)
            }),
          ])
        } finally {
          clearTimeout(timer)
        }
      }
      assert.deepEqual(errors, [])
      t.diagnostic('Restart after ' + phase)
      await close()
    }
    assert.deepEqual(counts, { service: 1, admin: 1, install: 1, migrate: 1, deploy: 2 })
  },
)
