import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plan, changes } from '../../tools/build-plan.mjs'

test('Incremental builds distinguish views, dependencies, styles and services', () => {
  const view = plan(['plugins/example/src/action.tsx'])
  assert.deepEqual([...view.plugins], ['example'])
  assert(view.styles && !view.full && !view.shell && !view.restart)
  const css = plan(['packages/ui/style.css'])
  assert(css.styles && !css.shared && !css.restart && !css.shell && !css.plugins.size)
  const source = 'packages/ui/picker.tsx'
  const selective = plan([source], false, {
    'app.js': [],
    one: [source],
    two: [],
    three: [source],
  })
  assert.deepEqual([...selective.plugins], ['one', 'three'])
  assert(!selective.shell && !selective.restart)
  const common = plan(['packages/runtime/index.tsx'])
  assert(common.shell && common.shared && !common.full)
  const layout = plan(['plugins/layout/src/settings.tsx'])
  assert.deepEqual([...layout.plugins], ['layout'])
  assert(!layout.restart && !layout.shell)
  assert(plan(['packages/services/project-skills.mjs']).restart)
  assert(plan(['skills/official/studio-plugin-dev/SKILL.md']).restart)
  const server = plan(['packages/server/index.mjs'])
  assert(server.restart && !server.shell && !server.styles && !server.plugins.size)
  const service = plan(['plugins/example/server/index.mjs'])
  assert(service.restart && !service.plugins.size)
  assert.deepEqual([...service.providers], ['example'])
  assert(plan(['package-lock.json']).full)
  assert(plan(['tools/monaco.mjs']).full)
  assert.deepEqual(changes({ old: 1, kept: 2 }, { kept: 2, fresh: 1 }), ['old', 'fresh'])
})
