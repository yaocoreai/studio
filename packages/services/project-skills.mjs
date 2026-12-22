import fs from 'node:fs'
import { join } from 'node:path'
import { atomic, exists, hash, json, userStudioHome } from './files.mjs'
import { check, idPattern } from '../contracts/index.mjs'
import { connectSkills, guideRevision } from './skill-guide.mjs'
import { validLanguage } from './language.mjs'

// A selection alone must never turn the root into a local extension environment.
export function selectionOnly(dir) {
  return (
    fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() &&
    fs.lstatSync(join(dir, 'skills.json'), { throwIfNoEntry: false })?.isFile() &&
    fs
      .readdirSync(dir)
      .every(
        (n) =>
          (n === '.DS_Store' && fs.lstatSync(join(dir, n)).isFile()) ||
          ['skills.json', '.skills-lock'].includes(n) ||
          /^skills\.json\.studio-[\da-f-]+$/.test(n),
      )
  )
}

export function projectSkills({ root, home, readonly, strictSource = false }, files) {
  const dir = join(root, '.studio'),
    path = join(dir, 'skills.json')
  const source = (r) =>
    r.global || home === userStudioHome() ? 'global' : home === dir ? 'local' : 'home-' + hash(home)
  function read() {
    check(!exists(dir) || fs.lstatSync(dir).isDirectory(), 'Invalid project environment')
    check(
      (fs.lstatSync(path, { throwIfNoEntry: false })?.size ?? 0) <= 256 * 1024,
      'Project selection too large',
    )
    const data = json(path, { version: 1, enabled: [] })
    const ids = new Set()
    check(
      data?.version === 1 &&
        Object.keys(data).every((k) => ['enabled', 'version'].includes(k)) &&
        Array.isArray(data.enabled) &&
        data.enabled.every((e) => {
          if (
            typeof e?.id !== 'string' ||
            !idPattern.test(e.id) ||
            ids.has(e.id) ||
            typeof e.source !== 'string' ||
            Object.keys(e).some((k) => !['id', 'source'].includes(k)) ||
            !/^(global|local|home-[a-f0-9]{64})$/.test(e.source)
          )
            return false
          ids.add(e.id)
          return true
        }),
      'Invalid .studio/skills.json',
    )
    return { enabled: data.enabled, version: hash(JSON.stringify(data)) }
  }
  function describe(rows) {
    let data
    try {
      data = read()
    } catch {}
    const revision = guideRevision(files)
    if (data && revision) data.version = hash(data.version + revision)
    return resolveSkills(rows, data, !!revision)
  }
  function resolveSkills(rows, data, connected) {
    const skills = rows
      .filter((r) => r.type === 'skill' && !r.removed)
      .map((r) => {
        const selection = data?.enabled.find((e) => e.id === r.id)
        const selected = selection?.source === source(r)
        const reason = !connected
          ? 'disconnected'
          : !data
            ? 'invalid'
            : r.changed || !r.meta
              ? 'changed'
              : r.pending
                ? 'pending'
                : !r.active
                  ? 'disabled'
                  : selection && !selected
                    ? 'shadowed'
                    : !selected
                      ? 'unselected'
                      : 'active'
        return {
          ...r,
          skillSource: source(r),
          projectDisconnected: !connected,
          selected,
          selectionVersion: data?.version,
          reason,
          active: reason === 'active',
        }
      })
    return {
      skills,
      missing:
        data?.enabled.filter((e) => !skills.some((r) => r.id === e.id)).map((e) => e.id) ?? [],
      invalid: !data,
    }
  }
  function syncIndex(rows, language, { connect = false, dry = false } = {}) {
    const revision = guideRevision(files)
    if (!connect && !revision) return false
    const active = resolveSkills(rows, read(), true).skills.filter((s) => s.active)
    return connectSkills(files, root, { dry, language, skills: active, connect, revision })
  }
  function change(row, enabled, version, { dry = false, rows = [row], language } = {}) {
    const revision = guideRevision(files)
    check(!readonly && typeof enabled === 'boolean' && revision, 'Project skills unavailable')
    check(
      row.type === 'skill' &&
        idPattern.test(row.id) &&
        (!enabled || (row.active && !row.pending && !row.changed && row.meta)),
      'Skill unavailable. Check studio skill info and enable it in its environment.',
    )
    const update = () => {
      const data = read()
      check(
        version === undefined || hash(data.version + revision) === version,
        'Selection changed. Refresh settings.',
      )
      if (!enabled && strictSource)
        check(
          !data.enabled.some((e) => e.id === row.id && e.source !== source(row)),
          'Skill source mismatch',
        )
      const next = data.enabled.filter((e) => e.id !== row.id)
      if (enabled) next.push({ id: row.id, source: source(row) })
      check(
        Buffer.byteLength(JSON.stringify({ version: 1, enabled: next }, null, 2)) < 256 * 1024,
        'Project selection too large',
      )
      if (!dry) {
        const changed = JSON.stringify(next) !== JSON.stringify(data.enabled)
        const previous = changed && exists(path) ? fs.readFileSync(path, 'utf8') : null
        const active = resolveSkills(rows, { enabled: next }, true).skills.filter((s) => s.active)
        if (changed) atomic(path, { version: 1, enabled: next })
        try {
          connectSkills(files, root, { language, skills: active, connect: false, revision })
        } catch (error) {
          if (changed) {
            if (previous === null) fs.unlinkSync(path)
            else atomic(path, previous)
          }
          throw error
        }
      }
      return { id: row.id, selected: enabled, dry }
    }
    if (dry) return update()
    const before = read()
    if (!enabled && !before.enabled.some((e) => e.id === row.id)) return update()
    const created = !exists(dir)
    if (created) fs.mkdirSync(dir, { mode: 0o700 })
    const lock = join(dir, '.skills-lock')
    fs.mkdirSync(lock)
    try {
      return update()
    } finally {
      fs.rmdirSync(lock)
      if (created && !exists(path) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir)
    }
  }
  return { describe, change, syncIndex }
}

export function skillText(row, language) {
  check(row?.active && !row.pending, 'Skill unavailable')
  return previewSkillText(row, language)
}

// Settings displays inert text. CLI discovery and invocation still require activation.
export function previewSkillText(row, language) {
  check(row?.type === 'skill' && !row.removed && !row.changed && row.meta, 'Skill unavailable')
  const suffixes = validLanguage(language)
    ? [...new Set([language, language.split(/[-_]/)[0], '', 'en'])]
    : ['']
  for (const suffix of suffixes) {
    const file = join(row.path, suffix ? 'SKILL.' + suffix + '.md' : 'SKILL.md')
    if (!exists(file)) continue
    const stat = fs.lstatSync(file)
    check(stat.isFile() && stat.nlink === 1 && stat.size <= 512 * 1024, 'Invalid skill file')
    return fs.readFileSync(file, 'utf8')
  }
  throw Error('Missing skill file')
}
