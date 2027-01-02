import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { openProject } from '@sitenera/sdk/static'
import { createPagePayload } from '@sitenera/sdk'
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export function fixture(t, siteId = 'north', revision = 1) {
  const stage = mkdtempSync(join(tmpdir(), 'astro-test-'))
  t.after(() => rmSync(stage, { recursive: true, force: true }))
  const sources = {}
  const starter = JSON.parse(readFileSync('plugins/sitenera/languages/site-starter.json'))
  for (const [key, text] of Object.entries(starter)) {
    const path = join(stage, key)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
    if (key.startsWith('themes/linen/')) sources[key.slice(13)] = text
  }
  const themeId = 'linen',
    origin = 'https://north.example',
    aliases = []
  const payload = { ...createPagePayload(openProject(stage), '/'), siteId, themeId }
  const hosts = [{ origin, manifest: [{ path: '/', hash: digest(payload) }] }]
  const snapshot = {
    siteId,
    origin,
    themeId,
    revision,
    pages: [{ path: '/', payload }],
    domains: [],
    aliases,
    version: digest({ siteId, revision, themeId, hosts, aliases }),
  }
  return { snapshot, sources, stage }
}
