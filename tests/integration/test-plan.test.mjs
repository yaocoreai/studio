import test from 'node:test'
import assert from 'node:assert/strict'
import { select, suite } from '../../tools/test-plan.mjs'
import { plan } from '../../tools/build-plan.mjs'
test('Local checks stay scoped and full suites retain owner tests', () => {
  assert(!select('fast').build)
  assert(!select('changed', ['docs/runtime.mx/en.mdx']).build)
  assert(!select('changed', ['plugins/git/skill/SKILL.md']).build)
  assert(select('plugin', ['layout']).files.some((f) => f.endsWith('keybindings.test.mjs')))
  assert.throws(() => select('plugin', ['../git']))
  const git = select('changed', ['plugins/git/server.mjs'])
  assert(git.skip.length && git.files.every((f) => f.startsWith('plugins/git/')))
  assert(select('contracts').files.some((f) => f.endsWith('worker-requests.test.mjs')))
  for (const kind of ['integration', 'e2e']) {
    assert(suite(kind).some((f) => f.startsWith('plugins/git/')))
    assert(!select(kind).skip.length)
  }
  assert(!plan(['plugins/git/tests/integration/git.test.mjs']).plugins.size)
  assert(!plan(['tools/test.mjs', 'docs/runtime.mx/en.mdx']).full)
  assert(plan(['languages/en/package.json']).plugins.has('language-en'))
})
