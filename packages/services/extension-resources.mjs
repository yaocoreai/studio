import fs from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { validateFont } from '../contracts/appearance.mjs'
import { check } from '../contracts/index.mjs'
import { inside } from './files.mjs'

export function resources(meta) {
  const names = meta.resources ?? []
  check(Array.isArray(names), 'Invalid resources')
  if (meta.proactiveSkill !== undefined)
    check(typeof meta.proactiveSkill === 'boolean' && (!meta.proactiveSkill || !!meta.skill), 'Invalid proactive skill')
  const result = new Set(names)
  if (meta.skill !== undefined) {
    check(
      typeof meta.skill === 'string' && /^skill\/(?:[\w-]+\/)*SKILL\.md$/.test(meta.skill),
      'Invalid skill path',
    )
    result.add(meta.skill)
  }
  for (const name of result) {
    check(
      typeof name === 'string' &&
        /^(skill|assets|locales|themes|contracts)\//.test(name) &&
        name.split('/').every((x) => /^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*$/u.test(x)) &&
        (!name.startsWith('skill/') || name.endsWith('.md')),
      'Invalid resource path',
    )
  }
  return result
}

// Shared by source builds, offline verification and package installation.
export function verifyResources(dir, meta) {
  const expected = resources(meta)
  let total = 0
  for (const name of expected) {
    const path = resolve(dir, name)
    const stat = fs.lstatSync(path)
    check(
      stat.isFile() && stat.nlink === 1 && fs.realpathSync(path) === path,
      'Linked or missing resource',
    )
    total += stat.size
    check(total <= 64 * 1024 * 1024, 'Package too large')
    if (name.endsWith('.woff2')) {
      check(stat.size <= 4 * 1024 * 1024, 'Invalid WOFF2 resource')
      validateFont(fs.readFileSync(path))
    }
    if (name.startsWith('skill/')) {
      check(stat.size <= 512 * 1024, 'Skill too large')
      const text = fs.readFileSync(path, 'utf8')
      for (const [, ref] of text.matchAll(/\]\((\.\.?\/[^)#]+\.md)(?:#[^)]*)?\)/g)) {
        const target = resolve(dirname(path), ref)
        check(
          inside(meta.skill ? dirname(join(dir, meta.skill)) : join(dir, 'skill'), target) &&
            expected.has(relative(dir, target).split(sep).join('/')),
          'Missing or invalid skill link: ' + ref,
        )
      }
    }
  }
}
