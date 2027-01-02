// Runs in the reviewed database child. A restore changes only the selected database.
export const backupHistory = String.raw`
if (choice?.history) {
  const i = ['local', 'online'].indexOf(choice.side)
  check(i >= 0)
  const site = i ? target : source
  const send = (value) => process.stdout.write(JSON.stringify(value))
  const exists = (
    await read(i, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='studio_cms_field_backups'")
  ).length
  const list = exists
    ? await read(
        i,
        'SELECT * FROM studio_cms_field_backups WHERE site_id=? ORDER BY created_at DESC,backup_id',
        site,
      )
    : []
  const available = []
  for (const b of list) {
    const r = sides[i].find((m) => m.id === b.module_id && m.type === 'model' && m.visibility === 'public')
    if (!r || !Object.hasOwn(group, b.kind) || !/^[a-z0-9_-]{1,128}$/.test(b.field_key)) continue
    const schema = parse(r.fixed_schema_json)
    const current = schema[group[b.kind]]?.find((f) => f.key === b.field_key)
    const definition = parse(b.definition_json)
    if (
      !current ||
      [current, definition.before, definition.after].some(
        (f) => f?.key !== b.field_key || f.visibility === 'private',
      )
    )
      continue
    available.push({ b, r, schema, current, definition })
  }
  if (action === 'compare' && choice.history === 'list') {
    send(
      available.map(({ b, r, definition }) => ({
        id: b.backup_id,
        date: b.created_at,
        model: logical(r),
        kind: b.kind,
        field: b.field_key,
        from: definition.before.type,
        to: definition.after.type,
      })),
    )
    return { mapped, fresh }
  }
  const found = available.find((v) => v.b.backup_id === choice.id)
  check(found)
  const { b, r, schema, current, definition } = found
  const key = b.field_key
  const records = (
    await read(
      i,
      'SELECT owner_id,value_json FROM studio_cms_field_values WHERE backup_id=? ORDER BY owner_id',
      choice.id,
    )
  ).map((v) => [v.owner_id, JSON.parse(v.value_json)])
  if (definition.results)
    check(
      definition.checksum === digest([definition.before, definition.after, definition.results, records]),
    )
  const originals = new Map(records)
  const results = new Map(definition.results ?? [])
  const defs = [current, current]
  defs[1 - i] = definition.before
  const restore = { side: i, values: [] }
  const engine = await conversion([r, r], defs, b.kind, key, restore)
  const plan = engine.plans[i ? 'local' : 'online']
  check(!plan.blocked)
  const rows = engine.data[i].rows
  const items = rows.map((row, n) => {
    const converted = plan.items[n]
    const item = { id: row.id, current: converted.before }
    if (!originals.has(row.id))
      return { ...item, added: true, keep: converted.after, manual: !!converted.needsInput }
    const raw = originals.get(row.id)
    originals.delete(row.id)
    const original = engine.original(raw)
    const conflict = !equal(converted.before, original) && results.get(row.id) !== digest(row.raw)
    return { ...item, original, keep: converted.after, manual: !!converted.needsInput, conflict }
  })
  const changed = !equal(definition.after, current)
  const version = digest([site, b, records, engine.stamp, r.revision, r.fixed_schema_json])
  if (action === 'compare') {
    send({ version, current, original: definition.before, items, changed, deleted: [...originals.keys()] })
    return { mapped, fresh }
  }
  check(
    action === 'resolve' &&
      choice.history === 'restore' &&
      choice.version === version &&
      (!changed || choice.acceptDefinition === true),
  )
  const decisions = new Map((choice.decisions ?? []).map((d) => [d.id, d]))
  for (const item of items) {
    const d = decisions.get(item.id)
    const take = item.added ? 'keep' : item.conflict ? d?.mode : 'original'
    check(take === 'original' || take === 'keep')
    const value = take === 'original' ? item.original : item.manual ? d?.value : item.keep
    check(value !== undefined)
    if (b.kind === '@module' && take === 'original' && definition.present === false) restore.remove = true
    restore.values.push(engine.encodeRestore(value))
  }
  await engine.apply(1 - i)
  const prop = group[b.kind]
  schema[prop] = schema[prop].map((f) => (f.key === key ? definition.before : f))
  compileModelFields(r.key, schema[prop])
  sql(
    i,
    "UPDATE cms_modules SET fixed_schema_json=?,revision=revision+1,entry_epoch=entry_epoch+1,updated_at=? WHERE id=? AND site_id=? AND revision=? AND fixed_schema_json=? AND visibility='public'",
    JSON.stringify(schema),
    new Date().toISOString(),
    r.id,
    site,
    r.revision,
    r.fixed_schema_json,
  )
  if (i) guard()
  else check(local.prepare('SELECT changes() n').get().n === 1)
  // The old field values are not a new common ancestor.
  const record = saved.get(logical(r))
  if (record && b.kind === '@entry') {
    const state = parse(record.state_json)
    state.migrated = [...new Set([...(state.migrated ?? []), key])]
    batch.push(
      db
        .prepare(
          'UPDATE studio_cms_schema_sync SET state_json=? WHERE site_id=? AND source_hash=? AND logical=? AND state_json=?',
        )
        .bind(JSON.stringify(state), target, scope, logical(r), record.state_json),
    )
    guard()
  }
  return { mapped, fresh }
}
`
