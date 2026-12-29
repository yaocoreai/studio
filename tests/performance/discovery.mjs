// Benchmark only the provider-independent lookup and opt-in guide paths, not process startup.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { guideCatalog } from '../../packages/cli/extension-query.mjs'
import { filesystem } from '../../packages/services/files.mjs'
import { discoverResource } from '../../packages/services/resource-discovery.mjs'
import { connectDiscovery, guideRevision } from '../../packages/services/skill-guide.mjs'

const fixture = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'studio-discovery-')))
const root = join(fixture, 'game')
const opts = { root, home: join(fixture, '.studio') }
const measure = (fn, count = 100) => {
  const samples = Array.from({ length: count }, () => {
    const start = performance.now()
    fn()
    return performance.now() - start
  }).sort((a, b) => a - b)
  return Number(samples[Math.ceil(count * 0.95) - 1].toFixed(3))
}
try {
  fs.mkdirSync(join(root, 'combat.probe'), { recursive: true })
  fs.writeFileSync(join(root, 'combat.probe/index.md'), '# Combat')
  const files = filesystem(opts)
  files.list = () => assert.fail('discovery enumerated an unrelated directory')
  connectDiscovery(files, root)
  const refresh = () => {
    const selected = new Set()
    const revision = guideRevision(files, selected)
    assert.equal(selected.size, 0)
    assert.equal(connectDiscovery(files, root, { connect: false, revision, catalog: [] }), false)
  }
  const rows = Array.from({ length: 500 }, (_, n) => {
    const id = 'plugin-' + n
    const path = join(fixture, id)
    fs.mkdirSync(join(path, 'skill'), { recursive: true })
    fs.writeFileSync(
      join(path, 'skill/SKILL.md'),
      '---\ndescription: Inspect ' + id + '\n---\n' + 'x'.repeat(16384),
    )
    return {
      id,
      path,
      type: 'plugin',
      active: true,
      meta: {
        id,
        skill: 'skill/SKILL.md',
        contributes: {
          slots: [
            {
              slot: 'project.types',
              id: 'project',
              match: { dir: true, extensions: [n === 0 ? '.probe' : '.' + id] },
              identify: { allFiles: ['index.md'] },
            },
          ],
        },
      },
    }
  })
  for (const size of [0, 10, 100, 500]) {
    const candidates = rows.slice(0, size)
    const lookup = () =>
      assert.equal(
        discoverResource('combat.probe/index.md', candidates, files, opts).id,
        size ? 'plugin-0' : null,
      )
    const guides = () => assert.equal(guideCatalog(candidates, 'en').length, size + 1)
    guides()
    console.log(
      JSON.stringify({
        size,
        unit: 'ms',
        lookupP95: measure(lookup),
        refreshP95: measure(refresh),
        catalogP95: measure(guides, 25),
      }),
    )
  }
} finally {
  fs.rmSync(fixture, { recursive: true, force: true })
}
