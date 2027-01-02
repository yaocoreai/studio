import { languagePack } from '../../../../tests/fixtures/language-pack.mjs'
import { mockTransfer } from '../../../../tests/fixtures/git-transfer.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'
const chinese = languagePack('zh-CN').messages
import gitChinese from '../../../../plugins/git/languages/zh-CN.json' with { type: 'json' }
import { isolateStorage } from '../../../../tests/fixtures/storage-env.mjs'

for (const dev of [true, false])
  test(
    'Git opens in an Explorer tab and commits local text · ' + (dev ? 'development' : 'bundled'),
    async (t) => {
      const temp = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'studio-tree-'))
      const transfer = dev ? mockTransfer(t, temp) : undefined
      const original = process.env.HOME
      process.env.HOME = temp
      const {seed}=await import('../../../../tests/fixtures/authorization.mjs')
      seed(temp)
      isolateStorage(t)
      let app, browser
      t.after(async () => {
        await browser?.close()
        if (app) {
          await new Promise((done) => {
            app.server.close(done)
            app.server.closeAllConnections()
          })
        }
        if (original === undefined) delete process.env.HOME
        else process.env.HOME = original
        fs.rmSync(temp, { recursive: true, force: true })
      })
      const { environment } = await import('../../../../packages/services/environment.mjs')
      const { serve } = await import('../../../../packages/server/index.mjs')
      const root = join(temp, 'work')
      fs.mkdirSync(root, { recursive: true })
      fs.writeFileSync(join(root, 'Test #1.txt'), 'fixture')
      const opts = {
        base: process.cwd(),
        root,
        home: join(temp, '.studio'),
        dev,
      }
      const env = environment(opts)
      const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
      git('init', '-q', '-b', 'main')
      const remote = join(temp, 'remote.git')
      git('init', '--bare', '-q', '-b', 'main', remote)
      git('remote', 'add', 'origin', remote)
      git('config', 'user.name', 'Studio Fixture')
      git('config', 'user.email', 'fixture@example.invalid')
      assert(!fs.existsSync(join(opts.home, 'extensions.lock.json')))
      assert(!fs.existsSync(join(opts.home, 'plugins/git')))
      app = await serve(opts, env, 0, true)

      browser = await chromium.launch({ channel: 'chrome' })

      const page = await browser.newPage()
      page.setDefaultTimeout(15000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      let idleReviews = 0
      page.on('request', request => {
        if (!request.url().endsWith('/api')) return
        const body = request.postDataJSON()
        if (body?.op === 'workerTrust') idleReviews++
      })
      await page.goto(app.url + '/#explorer')
      const explorer = page
        .frameLocator('[data-plugin="layout"]')
        .frameLocator('[data-plugin="explorer"][data-surface="page"]')
      const sidebar = explorer.getByRole('tree').first()
      if (transfer) {
        const file = sidebar.locator('[data-tree-path="Test #1.txt"]')
        await file.waitFor()
        await file.click()
        await page.waitForTimeout(3800)
        assert.equal(transfer.statusReads(), 0)
        assert.equal(idleReviews, 0)
        assert.equal(await file.innerText(), 'Test #1.txt')
      }
      await sidebar.getByText('.git', { exact: true }).click()
      const layout = page.frameLocator('[data-plugin="layout"]')
      const consent = layout.getByRole('alertdialog').filter({ hasText: 'Allow this worker to run?' })
      const view = explorer.frameLocator('[data-plugin="git"]')
      {
        if (dev) {
          const stageButton = (name) => view.getByRole('button', { name, exact: true })
          await stageButton('Stage').waitFor()
          assert(transfer.statusReads() > 0)
          await sidebar.locator('[data-tree-path="Test #1.txt"]').click()
          await view.locator('main').waitFor({ state: 'detached' })
          if (['darwin', 'win32'].includes(process.platform)) {
            const unchanged = transfer.statusReads()
            // Cross the former idle eviction boundary.
            await page.waitForTimeout(12500)
            await sidebar.getByText('.git', { exact: true }).click()
            await stageButton('Stage').waitFor()
            await page.waitForTimeout(500)
            assert.equal(transfer.statusReads(), unchanged)
            await sidebar.locator('[data-tree-path="Test #1.txt"]').click()
            await view.locator('main').waitFor({ state: 'detached' })
          }
          const reads = transfer.statusReads()
          fs.writeFileSync(join(root, 'Test #1.txt'), 'hidden edit')
          await page.waitForTimeout(3800)
          assert.equal(transfer.statusReads(), reads)
          // Cached rows render immediately. Wait for the actual refresh after the edit.
          const refreshed = page.waitForResponse(response =>
            response.url().endsWith('/api') && response.request().postDataJSON()?.args?.id === 'git.inspect',
          )
          await sidebar.getByText('.git', { exact: true }).click()
          assert((await refreshed).ok())
          await stageButton('Stage').waitFor()
          const idleReads = transfer.statusReads()
          assert(idleReads > reads)
          await page.waitForTimeout(3900)
          assert.equal(transfer.statusReads(), idleReads)
          await stageButton('Branches & tags').click()
          await view.getByRole('searchbox', { name: 'Filter branches and tags' }).waitFor()
          const afterRefs = transfer.statusReads()
          await view.getByRole('navigation').getByRole('button', { name: 'Changes' }).click()
          await stageButton('Stage').waitFor()
          assert.equal(transfer.statusReads(), afterRefs)
          git('add', '--', 'Test #1.txt')
          await stageButton('Unstage').waitFor()
          await stageButton('Unstage').click()
          await stageButton('Stage').waitFor()
          // Untracked files need no numstat subprocess. Give the fixture a working diff.
          transfer.pauseRead('diff --no-ext-diff')
          git('add', '--intent-to-add', '--', 'Test #1.txt')
          fs.writeFileSync(join(root, 'Test #1.txt'), 'fixture')
          const loading = view.getByRole('status').filter({ hasText: 'Checking changes' })
          await loading.waitFor()
          assert.equal(await loading.getAttribute('data-tone'), 'pending')
          assert.equal(
            Math.round(
              Number(await loading.getByRole('progressbar').getAttribute('aria-valuenow')),
            ),
            33,
          )
          const pid = transfer.readPid()
          await stageButton('Cancel').click()
          await view.getByText(/Loading cancelled/).waitFor()
          await view.locator('[role=status][data-tone=paused]').waitFor()
          const cancelledReads = transfer.statusReads()
          fs.writeFileSync(join(root, 'Test #1.txt'), 'fixture')
          await page.waitForTimeout(3800)
          assert.equal(transfer.statusReads(), cancelledReads)
          assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
          assert.equal(transfer.readPid(), pid)
          assert(await stageButton('Stage').isVisible())
          transfer.resumeRead()
          // Restore the untracked fixture before the batch tests.
          git('rm', '--cached', '--', 'Test #1.txt')
          const names = [
            'a.txt',
            'b.txt',
            'c.txt',
            'large.bin',
            ...Array.from({ length: 36 }, (_, i) => 'z' + i + '.txt'),
          ]
          for (const name of names) fs.writeFileSync(join(root, name), name)
          fs.truncateSync(join(root, 'large.bin'), 96 * 1024 * 1024 + 1)
          await stageButton('Refresh').click()
          const box = (name) =>
            view.getByRole('checkbox', { name: 'Working tree ' + name, exact: true })
          await box('a.txt').click()
          await box('c.txt').click({ modifiers: ['Shift'] })
          await stageButton('Stage selected (3)').click()
          await stageButton('Unstage all').waitFor()
          assert.equal(git('diff', '--cached', '--name-only'), names.slice(0, 3).join('\n'))
          await stageButton('Stage all').click()
          await view.getByRole('progressbar').waitFor()
          await stageButton('Cancel').click()
          await layout.locator('.toast[data-tone=info]').filter({ hasText: 'Cancelled' }).waitFor()
          assert.equal(git('diff', '--cached', '--name-only'), names.slice(0, 3).join('\n'))
          await stageButton('Stage all').click()
          await view.getByRole('checkbox', { name: 'Staged Test #1.txt' }).waitFor()
          assert.equal(git('diff', '--cached', '--name-only').split('\n').length, names.length + 1)
          assert.equal(git('rev-parse', ':large.bin'), git('hash-object', '--', 'large.bin'))
          await stageButton('Unstage all').click()
          await box('a.txt').waitFor()
          assert.equal(git('diff', '--cached', '--name-only'), '')
          for (const name of names) fs.unlinkSync(join(root, name))
          await stageButton('Refresh').click()
          await box('a.txt').waitFor({ state: 'detached' })
        }
        await view.getByRole('button', { name: 'Stage', exact: true }).click()
        assert.equal(await consent.count(), 0)
        assert(!fs.existsSync(join(temp, '.studio', 'trust', 'blocked-workers')))
        await view.getByRole('button', { name: 'Unstage', exact: true }).click()
        await view.getByRole('button', { name: 'Stage', exact: true }).click()
        await view.getByRole('textbox').fill('First revision')
        if (transfer) {
          transfer.pauseLocal()
          const before = git('ls-files', '--stage')
          await view.getByRole('button', { name: 'Commit staged changes' }).click()
          await view.getByRole('status').filter({ hasText: 'Creating commit' }).waitFor()
          await view.getByRole('button', { name: 'Cancel', exact: true }).click()
          await layout.locator('.toast[data-tone=info]').filter({ hasText: 'Cancelled' }).waitFor()
          assert.equal(git('ls-files', '--stage'), before)
          assert.equal(await view.getByRole('textbox').inputValue(), 'First revision')
          transfer.resumeLocal()
        }
        await view.getByRole('button', { name: 'Commit staged changes' }).click()
        await view.getByText('Working tree clean').waitFor()
        assert.equal(git('log', '-1', '--format=%s'), 'First revision')

        await explorer.getByRole('button', { name: 'Collapse sidebar' }).click()
        await page.setViewportSize({ width: 540, height: 760 })
        await view.getByRole('button', { name: 'Branches & tags' }).click()
        await view.getByRole('textbox', { name: 'Branch name' }).fill('review')
        await view.getByRole('button', { name: 'Create branch at HEAD' }).click()
        await view.getByText('review', { exact: true }).waitFor()
        assert.equal(git('branch', '--show-current'), 'main')
        const first = git('rev-parse', 'HEAD')
        fs.writeFileSync(join(root, 'second.txt'), 'another change')
        git('add', 'second.txt')
        git('commit', '-qm', 'Second revision')
        await view.getByRole('button', { name: 'History' }).click()
        await view.getByText('second.txt').waitFor()
        await view.locator('.git-open').click()
        await view.locator('.diff-lines').waitFor()
        await view.getByRole('button', { name: 'Side by side' }).click()
        await view.locator('.paired').first().waitFor()
        await view.getByRole('button', { name: 'Inline' }).click()
        await view.locator('.single').first().waitFor()
        await view.locator('.git-graph').first().waitFor()
        const selected = view.locator('.git-entry[aria-pressed=true]')
        await selected.press('ArrowDown')
        await view.getByText('Test #1.txt').waitFor()
        assert((await selected.innerText()).includes(first.slice(0, 9)))
        await selected.press('ArrowUp')
        await view.getByText('second.txt').waitFor()
        const filter = view.getByRole('searchbox', {
          name: 'Commit, author, ref or ID',
        })
        await view.getByText('Changed files').waitFor()
        await filter.fill('no-match')
        await view.getByText('No matches').waitFor()
        await filter.fill(first.slice(0, 9))
        await view.getByText('Test #1.txt').waitFor()
        await filter.fill('')
        await view.getByText('Test #1.txt').waitFor()
        const button = (name) => view.getByRole('button', { name, exact: true })
        if (dev) {
          await button('Create tag').click()
          const dialog = view.getByRole('alertdialog')
          await dialog.getByRole('textbox').fill('review-v1')
          transfer.pauseLocal()
          await dialog.getByRole('button', { name: 'Create', exact: true }).click()
          await dialog.getByRole('status').filter({ hasText: 'Checking repository' }).waitFor()
          await dialog.getByRole('button', { name: 'Cancel' }).click()
          await dialog.getByRole('status').waitFor({ state: 'detached' })
          assert.equal(git('tag', '--list', 'review-v1'), '')
          assert.equal(await dialog.getByRole('textbox').inputValue(), 'review-v1')
          transfer.resumeLocal()
          await dialog.getByRole('button', { name: 'Create', exact: true }).click()
          await dialog.waitFor({ state: 'hidden' })
          assert.equal(git('rev-parse', 'refs/tags/review-v1'), first)
        }
        await button('Publish to origin').click()
        await button('Push').waitFor()
        assert.equal(git('rev-parse', 'origin/main'), git('rev-parse', 'HEAD'))
        await button('main').click()
        const row = (name) =>
          view.locator('.git-row').filter({ has: page.getByText(name, { exact: true }) })
        await row('review').getByRole('button', { name: 'Switch' }).click()
        await button('review').waitFor()
        assert.equal(git('branch', '--show-current'), 'review')
        await row('main').getByRole('button', { name: 'Merge' }).click()
        await layout.locator('.toast[data-tone=success]').filter({ hasText: 'Merge · Completed' }).waitFor()
        assert.equal(git('rev-parse', 'HEAD'), git('rev-parse', 'main'))
        await row('main').getByRole('button', { name: 'Switch' }).click()
        await button('main').waitFor()
        const peer = join(temp, 'peer')
        git('clone', '-q', remote, peer)
        fs.writeFileSync(join(peer, 'incoming.txt'), 'from peer')
        git('-C', peer, 'add', 'incoming.txt')
        git(
          '-C',
          peer,
          '-c',
          'user.name=Peer',
          '-c',
          'user.email=peer@example.invalid',
          'commit',
          '-qm',
          'Incoming',
        )
        git('-C', peer, 'push', '-q')
        if (transfer) {
          transfer.pause()
          await button('Pull').click()
          const status = view.getByRole('status').filter({ hasText: 'Receiving objects' })
          await status.waitFor()
          assert.match(await status.innerText(), /2\/8.*1.50 MiB.*2.00 MiB\/s/)
          await button('Cancel').click()
          await layout.locator('.toast[data-tone=info]').filter({ hasText: 'Cancelled' }).waitFor()
          assert(!fs.existsSync(join(root, 'incoming.txt')))
          transfer.resume()
        }
        await button('Pull').click()
        await layout.locator('.toast[data-tone=success]').filter({ hasText: 'Pull · Completed' }).waitFor()
        const success = layout.locator('.toast[data-tone=success]')
        await success.waitFor()
        const colors = await success.evaluate((el) => {
          const root = el.ownerDocument.documentElement
          const original = root.getAttribute('data-theme')
          const result = ['light', 'dark'].map((theme) => {
            root.setAttribute('data-theme', theme)
            const style = getComputedStyle(el)
            return [style.color, style.backgroundColor]
          })
          if (original) root.setAttribute('data-theme', original)
          else root.removeAttribute('data-theme')
          return result
        })
        assert.notEqual(colors[0][0], colors[1][0])
        assert.notEqual(colors[0][1], colors[1][1])
        assert.equal(fs.readFileSync(join(root, 'incoming.txt'), 'utf8'), 'from peer')
        await button('Push').click()
        await layout.locator('.toast[data-tone=success]').filter({ hasText: 'Push · Completed' }).waitFor()
        await view.getByRole('navigation').getByRole('button', { name: 'Changes' }).click()
        fs.writeFileSync(join(root, 'Test #1.txt'), 'new text\n')
        await view.getByRole('button', { name: /View diff/ }).click()
        await view.getByText(/new text/).waitFor()
        await view.locator('.git-status[data-git-tone=warning]').waitFor()
        assert.equal(git('show', 'HEAD:Test #1.txt'), 'fixture')
        assert(await view.locator('main').evaluate((el) => el.scrollWidth <= el.clientWidth))
        await page.setViewportSize({ width: 1200, height: 780 })
        if (dev) {
          fs.writeFileSync(
            join(root, 'Test #1.txt'),
            Array.from({ length: 810 }, (_, i) => 'line ' + i + '\n').join(''),
          )
          await button('Refresh').click()
          const scroll = (locator, end = true) =>
            locator.evaluate((el, bottom) => {
              el.scrollTop = bottom ? el.scrollHeight : 0
            }, end)
          const diff = view.locator('.diff-lines')
          await button('Inline').click()
          await diff.locator('[data-count="400"]').waitFor()
          await scroll(diff)
          await diff.locator('[data-count="800"]').waitFor()
          await diff.getByText(/line 405$/).waitFor()
          await scroll(diff)
          await diff.getByText(/line 809$/).waitFor()
          assert((await diff.locator('.single').count()) < 100)
          await scroll(diff, false)
          await diff.getByText(/line 0$/).waitFor()
          for (let i = 0; i < 62; i++) git('commit', '--allow-empty', '-qm', 'History row ' + i)
          await button('History').click()
          const log = view.locator('.git-log .git-scroll')
          await log.locator('[data-count="60"]').waitFor()
          await scroll(log)
          const oldest = view.locator('.git-entry').filter({ hasText: 'First revision' })
          await oldest.click()
          await view.getByText('Test #1.txt').waitFor()
          assert((await log.locator('.git-entry').count()) < 48)
          await scroll(log, false)
          await view.locator('.git-entry').filter({ hasText: 'History row 61' }).waitFor()
          await filter.fill('First revision')
          await view.locator('.git-entry').filter({ hasText: 'First revision' }).waitFor()
          execFileSync('git', ['update-ref', '--stdin'], {
            cwd: root,
            input: Array.from(
              { length: 310 },
              (_, i) => 'create refs/tags/sample-' + (1000 + i) + ' HEAD\n',
            ).join(''),
          })
          await button('Branches & tags').click()
          const refs = view.locator('.git-workspace > .git-scroll')
          await refs.getByText('sample-1000').waitFor()
          await scroll(refs)
          await refs.getByText('sample-1150').waitFor()
          await scroll(refs)
          await refs.getByText('sample-1309').waitFor()
          assert((await refs.locator('.git-row').count()) < 100)
          await scroll(refs, false)
          await refs.getByText('sample-1000').waitFor()
        }
        const secondRoot = join(temp, 'second')
        fs.mkdirSync(secondRoot)
        execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: secondRoot })
        fs.writeFileSync(join(secondRoot, 'other.txt'), 'fixture')
        const secondOpts = { ...opts, root: secondRoot }
        const other = await serve(secondOpts, environment(secondOpts), 0, true)
        t.after(() => {
          other.server.closeAllConnections()
          other.server.close()
        })
        const second = await browser.newPage()
        second.setDefaultTimeout(15000)
        await second.goto(other.url + '/#explorer')
        const tree = second
          .frameLocator('[data-plugin="layout"]')
          .frameLocator('[data-plugin="explorer"][data-surface="page"]')
        await tree.getByRole('tree').first().getByText('.git', { exact: true }).click()
        const otherView = tree.frameLocator('[data-plugin="git"]')
        await otherView.getByRole('button', { name: 'Stage', exact: true }).waitFor()
        await layout.getByRole('button', { name: 'Settings', exact: true }).click()
        await layout
          .locator('.settings-menu button[aria-description]')
          .filter({ hasText: 'Git' })
          .click()
        await layout.getByRole('button', { name: 'Revoke trust' }).click()
        await otherView.getByRole('button', { name: 'Refresh' }).click()
        await otherView.getByText(/Git worker unavailable/).waitFor()
        await otherView
          .locator('[role=alert][data-tone=error]')
          .getByRole('button', { name: 'Reload' })
          .waitFor()
        await layout.getByRole('button', { name: 'Trust this version' }).click()
        await consent.getByRole('button', { name: 'Trust this version' }).click()
        await layout.getByLabel('Authorization password',{exact:true}).fill('Fictional Vault 2026')
        await layout.getByRole('button',{name:'Continue',exact:true}).click()
        await layout.getByRole('button', { name: 'Revoke trust' }).waitFor()
        await page.keyboard.press('Escape')
        await otherView.getByRole('button', { name: 'Refresh' }).click()
        await otherView.getByRole('button', { name: 'Stage', exact: true }).waitFor()
        if (dev) {
          const { saveLanguage } = await import('../../../../packages/services/language.mjs')
          saveLanguage('zh-CN')
          const localized = await browser.newPage()
          localized.setDefaultTimeout(15000)
          const zhRoot = join(temp, 'localized')
          fs.cpSync(root, zhRoot, { recursive: true })
          const zhOpts = { ...opts, root: zhRoot }
          const localizedApp = await serve(zhOpts, environment(zhOpts), 0, true)
          t.after(() => {
            localizedApp.server.closeAllConnections()
            localizedApp.server.close()
          })
          await localized.goto(localizedApp.url + '/#explorer')
          const shell = localized.frameLocator('[data-plugin="layout"]')
          const files = shell.frameLocator('[data-plugin="explorer"][data-surface="page"]')
          await files.getByRole('tree').first().getByText('.git', { exact: true }).click()
          const panel = files.frameLocator('[data-plugin="git"]')
          await panel.getByRole('button', { name: gitChinese.history }).click()
          await panel.locator('.git-entry').first().waitFor()
          await shell.getByRole('button', { name: chinese.Settings, exact: true }).click()
          await shell
            .locator('.settings-menu button[aria-description]')
            .filter({ hasText: chinese.Git })
            .first()
            .waitFor()
        }
        assert.deepEqual(errors, [])
      }
    },
  )
