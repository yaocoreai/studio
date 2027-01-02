import { backupHistory } from './cloud-history.mjs'
import { fieldConversion } from './cloud-conversion.mjs'
// Runs inside synchronize() in the reviewed child. Only hashes and conflict keys
// are persisted. Storage keys and row IDs belong to their own database.
export const modelSync = String.raw`
const structure = choice && ['@model', '@entry', '@module'].includes(choice.entry)
const scope = fingerprint(source)
if (!action)
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS studio_cms_schema_sync(site_id TEXT NOT NULL,source_hash TEXT NOT NULL,logical TEXT NOT NULL,state_json TEXT NOT NULL,issues_json TEXT NOT NULL,PRIMARY KEY(site_id,source_hash,logical))',
    )
    .run()
const query = 'SELECT * FROM cms_modules WHERE site_id=?'
const sides = [local.prepare(query).all(source), (await db.prepare(query).bind(target).all()).results]
const logical = (r) => r.logical_key ?? r.key
const catalogs = sides.map((list) => new Map(list.map((r) => [logical(r), r])))
const saved = new Map(
  (
    await db
      .prepare('SELECT * FROM studio_cms_schema_sync WHERE site_id=? AND source_hash=?')
      .bind(target, scope)
      .all()
  ).results.map((s) => [s.logical, s]),
)
const digest = (x) =>
  fingerprint(
    JSON.parse(
      JSON.stringify(x ?? null, (k, v) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.fromEntries(
              Object.keys(v)
                .sort()
                .map((key) => [key, v[key]]),
            )
          : v,
      ),
    ),
  )
const guard = () =>
  batch.push(db.prepare("SELECT CASE WHEN changes()=1 THEN 1 ELSE json_extract('stale','$') END"))
const sql = (i, text, ...args) => {
  if (i) batch.push(db.prepare(text).bind(...args))
  else local.prepare(text).run(...args)
}
const read = async (i, text, ...args) =>
  i
    ? (
        await db
          .prepare(text)
          .bind(...args)
          .all()
      ).results
    : local.prepare(text).all(...args)
const group = { '@entry': 'entryProperties', '@module': 'moduleProperties' }
const attrs = ['name', 'route_prefix', 'default_template_key', 'status', 'sort_order']
const tableFor = (r) => {
  check(/^[a-zA-Z0-9_.-]{1,128}$/.test(r.key))
  return '"cms_entry_' + r.key + '"'
}
function units(r, i) {
  const result = new Map()
  if (!r) return result
  const schema = parse(r.fixed_schema_json)
  delete schema.key
  for (const [kind, prop] of Object.entries(group)) {
    for (const f of schema[prop] ?? []) {
      check(/^[a-z0-9_-]{1,128}$/.test(f.key) && !result.has(kind + ':' + f.key))
      if (f.visibility !== 'private') result.set(kind + ':' + f.key, f)
    }
    delete schema[prop]
  }
  const parent = r.parent_key ? sides[i].find((p) => p.key === r.parent_key) : null
  check(!r.parent_key || parent?.visibility === 'public')
  result.set('@model:definition', {
    parent: parent ? logical(parent) : null,
    ...Object.fromEntries(attrs.map((k) => [k, r[k]])),
    schema,
  })
  return result
}
${fieldConversion}
${backupHistory}
const processed = new Set(),
  stack = new Set()
let resolved = false
async function model(name) {
  if (processed.has(name)) return
  check(!stack.has(name))
  stack.add(name)
  try {
    const pair = catalogs.map((c) => c.get(name))
    const record = saved.get(name)
    const state = record ? JSON.parse(record.state_json) : {}
    const previous = record ? JSON.parse(record.issues_json) : []
    const keys = [target, scope, name]
    const selected = structure && choice.model === name
    const write = (data, issues, pending) => {
      if (action && !selected) return
      const final = JSON.stringify(data)
      const text = pending ? JSON.stringify({ ...data, pending }) : final
      const list = JSON.stringify(issues)
      if (!record)
        batch.push(
          db.prepare('INSERT INTO studio_cms_schema_sync VALUES(?,?,?,?,?)').bind(...keys, text, list),
        )
      else if (record.state_json !== text || record.issues_json !== list) {
        batch.push(
          db
            .prepare(
              'UPDATE studio_cms_schema_sync SET state_json=?,issues_json=? WHERE site_id=? AND source_hash=? AND logical=? AND state_json=? AND issues_json=?',
            )
            .bind(text, list, ...keys, record.state_json, record.issues_json),
        )
        guard()
      }
      if (pending)
        confirm.push(
          db
            .prepare(
              'UPDATE studio_cms_schema_sync SET state_json=? WHERE site_id=? AND source_hash=? AND logical=? AND state_json=?',
            )
            .bind(final, ...keys, text),
        )
    }
    const forget = () => {
      batch.push(
        db
          .prepare(
            'DELETE FROM studio_cms_schema_sync WHERE site_id=? AND source_hash=? AND logical=? AND state_json=? AND issues_json=?',
          )
          .bind(...keys, record.state_json, record.issues_json),
      )
      guard()
    }
    if (!pair.some(Boolean)) {
      if (record && !action) forget()
      return
    }
    if (pair.some((r) => r && (r.type !== 'model' || r.visibility !== 'public'))) return
    check(/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(name))
    const input = pair.map(units)
    const ids = pair.map((r) => (r ? [r.id, r.key] : null))
    const signature = digest([ids[0], [...input[0]]])
    const recovering = state.pending?.from === signature
    const origin = new Map(state.hashes)
    const issues = action ? previous.slice() : []
    const active = (key) => selected && choice.entry + ':' + choice.field === key
    let migration
    const migrated=new Set(state.migrated??[])
    const choose = (key, values) => {
      check(active(key) && previous.includes(key))
      const version = digest([keys, ids, key, values, pair.map((r) => r?.revision), record.state_json,migration?.stamp])
      resolved = true
      if (action === 'compare') {
        process.stdout.write(
          JSON.stringify({ version, local: values[0] ?? null, online: values[1] ?? null, migration:migration?.plans }),
        )
        return
      }
      check(choice.version === version && ['local', 'online'].includes(choice.mode))
      issues.splice(issues.indexOf(key), 1)
      return choice.mode === 'local' ? 0 : 1
    }
    const lone = pair.findIndex((r) => !r)
    const restore = new Set(state.restore ?? [])
    if (pair[1] && action !== 'compare' && (!action || selected)) {
      const remote = pair[1]
      batch.push(
        db
          .prepare(
            "SELECT CASE WHEN EXISTS(SELECT 1 FROM cms_modules WHERE site_id=? AND id=? AND revision=? AND fixed_schema_json=? AND visibility='public' AND properties_json IS ?) THEN 1 ELSE json_extract('stale','$') END",
          )
          .bind(target, remote.id, remote.revision, remote.fixed_schema_json, remote.properties_json),
      )
    }
    const modelDeletion = lone >= 0 && record && !(recovering && lone === 0 && state.pending.create)
    if (modelDeletion) {
      const issue = '@model:delete'
      if (!active(issue)) {
        write(state, [issue])
        return
      }
      const index = choose(
        issue,
        pair.map((r, i) => (r ? Object.fromEntries(input[i]) : null)),
      )
      if (action === 'compare') return
      if (index !== lone) restore.add('@model')
      if (index === lone) {
        const i = 1 - lone,
          r = pair[i],
          site = i ? target : source
        const table = tableFor(r)
        check(!Object.keys(JSON.parse(r.properties_json ?? '{}') ?? {}).length)
        check(
          !Object.values(group).some((k) =>
            parse(r.fixed_schema_json)[k]?.some((f) => f.visibility === 'private'),
          ),
        )
        const checks = [
          ['SELECT 1 FROM cms_pages WHERE module_id=?', [r.id]],
          ['SELECT 1 FROM cms_modules WHERE site_id=? AND parent_key=?', [site, r.key]],
          ['SELECT 1 FROM cms_index_references WHERE reference_key IN (?,?)', [r.key, name]],
          [
            'SELECT 1 FROM studio_cms_entry_sync WHERE site_id=? AND module_id=?',
            [target, i ? r.id : state.ids[1][0]],
          ],
        ]
        if ((await read(i, 'PRAGMA table_info(' + table + ')')).length)
          checks.push(['SELECT 1 FROM ' + table, []])
        for (const [q, args] of checks) {
          if (!i && q.includes('studio_cms_entry_sync'))
            check(
              !(await db
                .prepare(q + ' LIMIT 1')
                .bind(...args)
                .first()),
            )
          else
            sql(
              i,
              'SELECT CASE WHEN NOT EXISTS(' + q + ") THEN 1 ELSE json_extract('dependent data','$') END",
              ...args,
            )
        }
        sql(
          i,
          "DELETE FROM cms_modules WHERE site_id=? AND id=? AND revision=? AND fixed_schema_json=? AND visibility='public'",
          site,
          r.id,
          r.revision,
          r.fixed_schema_json,
        )
        if (i) guard()
        else check(local.prepare('SELECT changes() n').get().n === 1)
        if (i) forget()
        else
          confirm.push(
            db
              .prepare(
                'DELETE FROM studio_cms_schema_sync WHERE site_id=? AND source_hash=? AND logical=? AND state_json=?',
              )
              .bind(...keys, record.state_json),
          )
        return
      }
    }
    const output = input.map((m) => new Map(m))
    const paths = new Set([...input[0].keys(), ...input[1].keys(), ...origin.keys()])
    const blocked = new Set()
    const storage = (f) =>
      f &&
      Object.fromEntries(
        Object.entries(f).filter(
          ([k]) => !['label', 'description', 'placeholder', 'help', 'hint', 'sortOrder'].includes(k),
        ),
      )
    for (const key of paths) {
      const [kind, field] = key.split(':')
      const values = input.map((m) => m.get(key))
      const [a, b] = values.map(digest)
      if (
        kind !== '@model' &&
        pair.some(
          (r) =>
            r &&
            parse(r.fixed_schema_json)[group[kind]]?.some(
              (f) => f.key === field && f.visibility === 'private',
            ),
        )
      ) {
        blocked.add(field)
        continue
      }
      if (action && !active(key) && !modelDeletion) {
        if (previous.includes(key) && kind === '@entry' && !equal(storage(values[0]), storage(values[1])))
          blocked.add(field)
        continue
      }
      let pick
      if (lone >= 0 && !values[1 - lone]) {
        origin.delete(key)
        continue
      }
      if (lone >= 0) pick = 1 - lone
      else if (active(key)) {
        if(kind!=='@model'&&values.every(Boolean)&&!equal(storage(values[0]),storage(values[1]))){
          migration=await conversion(pair,values,kind,field)
        }
        pick = choose(key, values)
        if (action === 'compare') return
      } else if (a === b) {
        if (values[0]) origin.set(key, a)
        else origin.delete(key)
        continue
      } else if (recovering && state.pending.keys.includes(key)) pick = 1
      else if (!origin.has(key) && values.includes(undefined)) pick = values[0] ? 0 : 1
      else if (values.every(Boolean) && origin.get(key) === a) pick = 1
      else if (values.every(Boolean) && origin.get(key) === b) pick = 0
      const unsafe =
        kind !== '@model' && values.every(Boolean) && !equal(storage(values[0]), storage(values[1]))
      if (pick === undefined || (unsafe && !active(key))) {
        issues.push(key)
        if (unsafe || !values.every(Boolean)) blocked.add(field)
        continue
      }
      const value = values[pick]
      if (active(key) && kind === '@entry' && values.includes(undefined)) restore.add(field)
      if(unsafe&&active(key)){
        await migration.apply(pick)
        if(kind==='@entry')migrated.add(field)
      }else if (!value) {
        check(kind !== '@model' && active(key))
        for (const [i, r] of pair.entries()) {
          const table = tableFor(r)
          if (!value) {
            const idx =
              "SELECT 1 FROM cms_index_references WHERE field_key=? AND ((owner_type='siteModule' AND owner_id=?) OR (owner_type='siteModuleEntry' AND owner_id IN (SELECT id FROM " +
              table +
              ')))'
            if ((await read(i, 'PRAGMA table_info(' + table + ')')).length)
              sql(
                i,
                'SELECT CASE WHEN NOT EXISTS(' + idx + ") THEN 1 ELSE json_extract('referenced','$') END",
                field,
                r.id,
              )
          }
          if (kind === '@module') check((JSON.parse(r.properties_json ?? '{}') ?? {})[field] == null)
          else if (
            (await read(i, 'PRAGMA table_info(' + table + ')')).some((c) => c.name === 'field_' + field)
          ) {
            sql(
              i,
              'SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM ' +
                table +
                ' WHERE "field_' +
                field +
                "\" IS NOT NULL) THEN 1 ELSE json_extract('populated','$') END",
            )
          }
        }
      }
      if (value) {
        output[1 - pick].set(key, value)
        origin.set(key, digest(value))
      } else {
        output[1 - pick].delete(key)
        origin.delete(key)
      }
    }
    if (selected) check(resolved)
    const pulled = new Set()
    let remoteColumns, remoteFields
    const parents = output.map((m) => m.get('@model:definition').parent)
    for (const parent of new Set(parents)) {
      if (!parent) continue
      if (!action && catalogs.some((c) => c.get(parent)?.type === 'model')) await model(parent)
    }
    const parentKeys = catalogs.map((c, i) => (parents[i] ? c.get(parents[i])?.key : null))
    if (parentKeys.includes(undefined)) {
      check(!selected)
      return
    }
    for (const [i, c] of catalogs.entries()) {
      const visited = new Set([name])
      let ancestor = parents[i]
      while (ancestor) {
        check(!visited.has(ancestor))
        visited.add(ancestor)
        const p = c.get(ancestor)
        check(p?.visibility === 'public')
        ancestor = p.parent_key ? logical([...c.values()].find((v) => v.key === p.parent_key)) : null
      }
    }
    for (const i of [0, 1]) {
      const r = pair[i],
        site = i ? target : source
      const id = r?.id ?? state.ids?.[i]?.[0] ?? crypto.randomUUID()
      const key = r?.key ?? state.ids?.[i]?.[1] ?? 'm' + id.replaceAll('-', '')
      const table = tableFor({ key })
      const old = r ? parse(r.fixed_schema_json) : {}
      const info = output[i].get('@model:definition')
      const schema = { ...info.schema, key }
      for (const [kind, prop] of Object.entries(group)) {
        const entries = [...output[i]].filter(([path]) => path.startsWith(kind + ':')).map(([, v]) => v)
        const privateFields = (old[prop] ?? []).filter((f) => f.visibility === 'private')
        check(!entries.some((f) => privateFields.some((p) => p.key === f.key)))
        if (entries.length || old[prop]) schema[prop] = [...entries, ...privateFields]
      }
      compileModelFields(key, schema.moduleProperties ?? [])
      const entry = compileModelFields(key, schema.entryProperties ?? [])
      const layout = compileEntityLayout({ key, entry })
      const columns = await read(i, 'PRAGMA table_info(' + table + ')')
      const writable = !action || (selected && action === 'resolve')
      if (i) {
        remoteColumns = columns
        remoteFields = entry.fields
      }
      if (!writable) continue
      if (!columns.length) {
        check(!r || !record)
        if (i) fresh.add(table)
        for (const cmd of entitySchema(
          layout,
          schema.view === 'tree' ? (schema.listCreatedAt ?? 'asc') : undefined,
        ))
          sql(i, cmd.sql)
      } else {
        check(r || state.ids?.[i]?.[1] === key)
        for (const f of entry.fields) {
          if (blocked.has(f.key)||migration&&i===(choice.mode==='local'?1:0)&&choice.entry==='@entry'&&choice.field===f.key) continue
          const type = cmsFieldType(f.type).column.sqlType
          check(
            ['TEXT', 'INTEGER', 'REAL', 'BIGINT'].includes(type) && /^field_[a-z0-9_-]+$/.test(f.column),
          )
          const col = columns.find((c) => c.name === f.column)
          if (!col) {
            sql(i, 'ALTER TABLE ' + table + ' ADD COLUMN "' + f.column + '" ' + type + ' NULL')
            if (!i) pulled.add(f.column)
          } else
            check(
              !col.notnull &&
                (col.type.toUpperCase() === type ||
                  (['INT', 'INTEGER', 'BIGINT'].includes(col.type.toUpperCase()) &&
                    ['INTEGER', 'BIGINT'].includes(type))),
            )
        }
      }
      const json = r && equal(schema, old) ? r.fixed_schema_json : JSON.stringify(schema)
      const now = new Date().toISOString()
      const values = attrs.map((k) => info[k])
      const parentName = parents[i]
      const groupKey = parentName ? catalogs[i].get(parentName).group_key : name
      if (!r) {
        sql(
          i,
          "INSERT INTO cms_modules(id,key,logical_key,parent_key,site_id,group_key,type,visibility,name,route_prefix,default_template_key,status,sort_order,fixed_schema_json,properties_json,created_at,updated_at) VALUES(?,?,?,?,?,?,'model','public',?,?,?,?,?,?,?,?,?)",
          id,
          key,
          name,
          parentKeys[i],
          site,
          groupKey,
          ...values,
          json,
          '{}',
          now,
          now,
        )
      } else if (
        json !== r.fixed_schema_json ||
        (r.parent_key ?? null) !== parentKeys[i] ||
        attrs.some((k) => r[k] !== info[k])
      ) {
        sql(
          i,
          "UPDATE cms_modules SET parent_key=?,group_key=?,name=?,route_prefix=?,default_template_key=?,status=?,sort_order=?,fixed_schema_json=?,revision=revision+1,entry_epoch=entry_epoch+1,updated_at=? WHERE id=? AND site_id=? AND visibility='public' AND revision=? AND fixed_schema_json=?",
          parentKeys[i],
          groupKey,
          ...values,
          json,
          now,
          id,
          site,
          r.revision,
          r.fixed_schema_json,
        )
        if (i) guard()
      }
      ids[i] = [id, key]
      pair[i] = {
        ...r,
        id,
        key,
        parent_key: parentKeys[i],
        fixed_schema_json: json,
        group_key: groupKey,
        type: 'model',
        visibility: 'public',
        logical_key: name,
      }
      catalogs[i].set(name, pair[i])
    }
    const changed = [...paths].filter((k) => !equal(input[0].get(k), output[0].get(k)))
    write(
      { ids, hashes: [...origin], ...(action&&migrated.size&&{migrated:[...migrated]}), ...(action && restore.size && { restore: [...restore] }) },
      issues,
      changed.length ? { from: signature, keys: changed, create: lone === 0 } : undefined,
    )
    const [left, right] = pair
    const localFields = compileModelFields(
      left.key,
      parse(left.fixed_schema_json).entryProperties ?? [],
    ).fields
    const props = remoteFields.filter(
      (f) =>
        !blocked.has(f.key) &&
        localFields.some(
          (l) => l.key === f.key && l.type === f.type && l.definition.visibility !== 'private',
        ),
    )
    mapped.set(left.key, {
      id: right.id,
      key: right.key,
      exists: !!remoteColumns.length,
      table: tableFor(right),
      schemaJson: right.fixed_schema_json,
      properties: props,
      pulled,
      restore,
      migrated,
      fields: new Set([...remoteFields, ...localFields].map((f) => f.column)),
      group: right.group_key,
    })
  } finally {
    stack.delete(name)
    processed.add(name)
  }
}
for (const name of new Set([...catalogs[0].keys(), ...catalogs[1].keys(), ...saved.keys()])) {
  if (action && choice.model !== name) continue
  await model(name)
}
if (structure) check(resolved)
`
