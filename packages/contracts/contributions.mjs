import {validateAppearance} from './appearance.mjs'
import { allowsViewReplacement } from './slot-policy.mjs'
import { formValues } from './forms.mjs'
// Serializable contributions shared by compiled and declarative extensions.
const identifier = /^[a-zA-Z][\w.-]{0,127}$/
export { matchContext } from './mappings.mjs'
export function contributions(meta, providers = []) {
  const qualify = (id) => (id.startsWith(meta.id + '.') ? id : meta.id + '.' + id)
  const rows = (meta.contributes?.slots || []).map((row) => ({
    ...row,
    id: row.id || (row.command ? qualify(row.command) : ''),
    ...(row.command
      ? { command: row.command.includes('.') ? row.command : qualify(row.command) }
      : {}),
  }))
  for (const command of meta.commands || []) {
    if (command.slot)
      rows.push({
        id: qualify(command.id),
        slot: command.slot,
        command: qualify(command.id),
        title: command.title,
        order: command.order,
        group: command.group,
        ...(command.choices ? { choices: command.choices, field: command.field } : {}),
        ...(command.requiresWrite ? { requiresWrite: true } : {}),
        condition: command.ext
          ? { ...command.condition, 'item.ext': command.ext }
          : command.condition,
      })
  }
  if (meta.view && !rows.some((row) => row.render)) {
    if (meta.layout) rows.push({ slot: 'shell.root', id: meta.id, render: true })
    else {
      const kind = meta.ext ? 'resource' : 'page'
      for (const provider of providers) {
        for (const row of provider.viewDefaults?.[kind] || []) {
          if (rows.some((r) => r.slot === row.slot && r.id === meta.id)) continue
          rows.push({
            ...row,
            id: meta.id,
            title: meta.title || meta.id,
            ...(meta.ext ? { condition: { 'item.dir': false, 'item.ext': meta.ext } } : {}),
          })
        }
      }
    }
  }
  return rows
}
export function validateContributions(meta) {
  if (meta.viewDefaults !== undefined) {
    const defaults = meta.viewDefaults
    if (!defaults || typeof defaults !== 'object' || Array.isArray(defaults))
      throw Error('Invalid view defaults')
    for (const [kind, entries] of Object.entries(defaults)) {
      if (!['page','resource'].includes(kind) || !Array.isArray(entries))
        throw Error('Invalid view defaults')
      const seen = new Set()
      for (const row of entries) {
        if (!row || !meta.exposes?.slots?.some(s=>s.id === row.slot) ||
            !allowsViewReplacement(row.slot) || row.slot === 'shell.root' ||
            seen.has(row.slot) || Object.keys(row).some(k=>!['slot','render'].includes(k)) ||
            (row.render !== undefined && typeof row.render !== 'boolean'))
          throw Error('Invalid default slot')
        seen.add(row.slot)
      }
    }
  }
  const keys = new Set()
  for (const row of contributions(meta)) {
    if(row.replaces!==undefined && (!row.render || !allowsViewReplacement(row.slot) || typeof row.replaces!=='string' || !/^[a-z][a-z0-9-]{0,62}$/.test(row.replaces) || row.replaces===meta.id))throw Error('Invalid replacement owner')
    if (!identifier.test(row.slot) || !identifier.test(row.id)) throw Error("Invalid slot contribution")
    if (row.slot === 'resource.types' || row.slot === 'resource.converters') {
      if (
        !Array.isArray(row.match?.extensions) ||
        !row.match.extensions.length ||
        row.match.extensions.some(
          (ext) => typeof ext !== 'string' || !/^\.[a-z0-9][a-z0-9_-]{0,39}$/.test(ext),
        ) ||
        row.render ||
        row.condition ||
        row.command ||
        row.openWith ||
        row.role
      )
        throw Error('INVALID_INPUT')
      if (row.slot === 'resource.types') {
        if (!row.create) throw Error('INVALID_INPUT')
        formValues(row.create.schema, row.create.uiSchema, {}, '', false)
      } else if (!row.converter) throw Error('INVALID_INPUT')
    }
    if (
      row.converter !== undefined &&
      (row.slot !== 'resource.converters' ||
        !['import', 'export'].includes(row.converter?.operation) ||
        typeof row.converter?.service !== 'string' ||
        !identifier.test(row.converter.service) ||
        !Array.isArray(row.converter.targets) ||
        !row.converter.targets.length ||
        row.converter.targets.some((t) => typeof t !== 'string' || !/^\.[a-z0-9_-]+$/.test(t)))
    )
      throw Error('INVALID_INPUT')
    if (
      row.create !== undefined &&
      (row.slot !== 'resource.types' ||
        !row.match?.extensions?.length ||
        !row.create?.schema?.properties ||
        row.create.template === undefined ||
        JSON.stringify(row.create).length > 262144 ||
        row.condition ||
        row.render)
    )
      throw Error('INVALID_INPUT')
    validateAppearance(row,meta.resources)
    if(row.acceptsUri!==undefined && (row.acceptsUri!==true||!meta.viewBundle||!row.render||meta.id==='file'||meta.contributes.slots.filter(r=>r.acceptsUri).length!==1))throw Error('Invalid URI receiver')
    if(row.tree!==undefined && (row.slot!=='project.types'||row.tree!==true||!meta.provides?.some(s=>s.resourceOperation==='list' && (s.protocol??meta.id)===meta.id)))throw Error('Project tree requires a list provider')
    if (row.slot === 'ui.languages') {
      if (
        !/^[a-z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(row.id) ||
        ['en', 'zh-cn'].includes(row.id.toLowerCase()) ||
        row.id.length > 64 ||
        typeof row.title !== 'string' ||
        !row.title.trim() ||
        !row.messages ||
        Array.isArray(row.messages) ||
        typeof row.messages !== 'object' ||
        !Object.keys(row.messages).length ||
        Object.entries(row.messages).some(
          ([k, v]) =>
            !k.trim() ||
            typeof v !== 'string' ||
            !v.trim() ||
            ['__proto__', 'constructor', 'prototype'].includes(k),
        ) ||
        row.render ||
        row.command ||
        row.condition ||
        row.match
      )
        throw Error("Invalid language pack")
    }
    if (
      row.match !== undefined &&
      (!row.match ||
        typeof row.match.dir !== 'boolean' ||
        !Array.isArray(row.match.extensions) ||
        !row.match.extensions.every((ext) => typeof ext === 'string'))
    )
      throw Error("Invalid resource match")
    if (
      row.slot !== 'ui.fonts' && row.role !== undefined &&
      !['primary', 'alternative', 'editor', 'fallback'].includes(row.role)
    )
      throw Error("Invalid contribution role")
    if (
      row.openWith !== undefined &&
      (!Array.isArray(row.openWith) ||
        !row.openWith.every((k) => typeof k === 'string' && k.length <= 128))
    )
      throw Error("Invalid mapping types")
    if (
      (row.slot === 'project.types' && row.match?.dir === false) ||
      (row.projectType !== undefined && row.match?.dir === false)
    )
      throw Error("Invalid project type")
    if (
      row.presentation !== undefined &&
      (row.slot !== 'project.types' || !['package', 'folder'].includes(row.presentation))
    )
      throw Error("Invalid project presentation")
    if (
      row.identify !== undefined &&
      (row.slot !== 'project.types' ||
        !row.match?.dir ||
        !row.identify ||
        !Object.keys(row.identify).length ||
        !Object.entries(row.identify).every(
          ([k, v]) =>
            ['allFiles', 'anyFiles', 'allDirectories'].includes(k) &&
            Array.isArray(v) &&
            v.length &&
            v.length <= 32 &&
            v.every(
              (n) => typeof n === 'string' && /^[\w.-]{1,128}$/.test(n) && n !== '.' && n !== '..',
            ),
        ))
    )
      throw Error("Invalid project detection conditions")
    if (
      row.projectType !== undefined &&
      (typeof row.projectType !== 'string' ||
        row.projectType.split(':').length !== 2 ||
        !row.projectType.split(':').every((v) => identifier.test(v)))
    )
      throw Error("Invalid project type")
    if (
      row.viewerCapabilities !== undefined &&
      (row.slot !== 'resource.views' ||
        !row.viewerCapabilities ||
        typeof row.viewerCapabilities !== 'object' ||
        Array.isArray(row.viewerCapabilities) ||
        !Object.entries(row.viewerCapabilities).every(
          ([k, v]) =>
            ['preview', 'edit', 'convert', 'export'].includes(k) && typeof v === 'boolean',
        ))
    )
      throw Error("Invalid viewer capabilities")
    const key = row.slot + ':' + row.id
    if (keys.has(key)) throw Error("Duplicate slot contribution " + key)
    keys.add(key)
    if (row.render && !meta.view && !meta.entry && !meta.viewBundle) throw Error("Missing view entry")
    if (row.actions !== undefined && row.slot.endsWith('.menu')) {
      if (
        row.choices ||
        !Array.isArray(row.actions) ||
        !row.actions.length ||
        !row.actions.every(
          (action) =>
            typeof action?.title === 'string' &&
            action.title.trim() &&
            typeof action.command === 'string' &&
            identifier.test(action.command) &&
            (action.condition === undefined ||
              (action.condition &&
                typeof action.condition === 'object' &&
                !Array.isArray(action.condition))),
        )
      )
        throw Error("Invalid submenu command")
    }
    if (
      row.choices &&
      (!Array.isArray(row.choices) ||
        !row.choices.length ||
        !row.choices.every((value) => typeof value === 'string' && value.trim()) ||
        new Set(row.choices).size !== row.choices.length)
    )
      throw Error("Invalid menu option")
    if (row.condition && (typeof row.condition !== 'object' || Array.isArray(row.condition)))
      throw Error("Invalid context condition")
  }
}
