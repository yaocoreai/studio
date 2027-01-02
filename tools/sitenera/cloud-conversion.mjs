// This code runs inside the reviewed WebUnit child. Preview and commit use the
// same codec and immutable input snapshot. Backups stay in the database of origin.
export const fieldConversion = String.raw`
async function conversion(pair, definitions, kind, key, restore) {
  const moduleField = kind === '@module'
  const { encodeFixedInput } = await import('./apps/service/src/features/cms/entry/fixed-input.ts')
  const { encodeEntityValue, decodeEntityValue } =
    await import('./apps/service/src/features/cms/entry/entity-codec.ts')
  const { encodeFixedValue, decodeFixedValue } =
    await import('./apps/service/src/features/cms/entry/fixed-codec.ts')
  const { projectFixedSearchFields } = await import('./apps/service/src/features/cms/entry/fixed-search.ts')
  const { collectFixedInputReferences } =
    await import('./apps/service/src/features/cms/entry/fixed-references.ts')
  const { publicationIntent } = await import('./apps/service/src/features/cms/publication/intent.ts')
  const { markEntryLists } = await import('./apps/service/src/features/cms/entry/list-cache.ts')
  const encode = moduleField ? encodeFixedValue : encodeEntityValue
  const decode = moduleField ? decodeFixedValue : decodeEntityValue
  const compiled = definitions.map((d, i) => compileModelFields(pair[i].key, [d]).fields[0])
  const name = '"field_' + key + '"'
  const owner = moduleField ? 'siteModule' : 'siteModuleEntry'
  const data = []
  const types = compiled.map((f) => cmsFieldType(f.type).column.sqlType)
  check(types.every((t) => ['TEXT', 'INTEGER', 'REAL', 'BIGINT'].includes(t)))
  for (const [i, r] of pair.entries()) {
    if (restore && restore.side !== i) {
      data.push(null)
      continue
    }
    const site = i ? target : source
    const table = tableFor(r)
    const config = (
      await read(
        i,
        'SELECT value_raw FROM config_records WHERE key=? AND deleted_at IS NULL',
        site === 'site' ? 'cms.site' : 'cms.sites.' + site + '.site',
      )
    )[0]
    const locale = (config ? parse(config.value_raw).defaultLocale : null)?.toLowerCase() ?? 'en'
    let rows,
      revision = false,
      sqlType
    if (moduleField) {
      const values = parse(r.properties_json ?? '{}')
      rows = [{ id: r.id, raw: values[key] ?? null, revision: r.revision }]
    } else {
      const cols = await read(i, 'PRAGMA table_info(' + table + ')')
      const column = cols.find((c) => c.name === compiled[i].column)
      check(column && !column.notnull)
      sqlType = column.type.toUpperCase()
      revision = cols.some((c) => c.name === 'revision')
      const fields = ['revision', 'updated_at', 'page_id', 'translation_generation'].filter((k) =>
        cols.some((c) => c.name === k),
      )
      const select =
        'SELECT id,' + name + ' AS raw' + fields.map((k) => ',' + k).join('') + ' FROM ' + table
      rows = await read(
        i,
        select +
          ' WHERE module_id=? AND id IN (SELECT entry_id FROM cms_site_entries WHERE site_id=?) ORDER BY id',
        r.id,
        site,
      )
      check((await read(i, 'SELECT count(*) AS n FROM ' + table))[0].n === rows.length)
    }
    check(
      rows.every(
        (row) =>
          typeof row.raw !== 'number' ||
          (Number.isFinite(row.raw) && (!Number.isInteger(row.raw) || Number.isSafeInteger(row.raw))),
      ),
    )
    data.push({ site, table, locale, rows, sqlType, revision })
  }
  const modes = ['local', 'online']
  const plans = {}
  function attempt(f, value, manual) {
    let v = value
    if (!manual && v !== null) {
      if (f.storage === 'text' && ['boolean', 'number'].includes(typeof v)) v = String(v)
      if (['real', 'integer'].includes(f.storage) && typeof v === 'string') {
        const n = Number(v)
        check(Number.isFinite(n) && String(n) === v)
        v = n
      }
      if (f.storage === 'boolean' && [0, 1, '0', '1', 'true', 'false'].includes(v))
        v = [1, '1', 'true'].includes(v)
    }
    if (typeof v === 'number')
      check(Number.isFinite(v) && (!Number.isInteger(v) || Number.isSafeInteger(v)))
    if (v === null) check(!f.definition.required)
    const schema = { fields: [f] }
    const values = { [key]: v }
    const encoded = encodeFixedInput(schema, values, { encode })[key]
    const result = decode(f, encoded)
    check(equal(result, v))
    check(!collectFixedInputReferences(schema, values).length)
    return { encoded, result }
  }
  for (const [pick, mode] of modes.entries()) {
    const i = 1 - pick,
      from = compiled[i],
      to = compiled[pick]
    if (!data[i]) continue
    const items = data[i].rows.map((row) => {
      let before = row.raw
      try {
        if (!moduleField) {
          const decoded = decode(from, row.raw)
          check(equal(encode(from, decoded), row.raw))
          before = decoded
        }
        const { result } = attempt(to, before, false)
        return { id: row.id, before, after: result }
      } catch {
        return { id: row.id, before, needsInput: true }
      }
    })
    const compatible = (actual, type) =>
      actual === type ||
      (['INTEGER', 'BIGINT', 'INT'].includes(actual) && ['INTEGER', 'BIGINT'].includes(type))
    const blocked = !!(
      from.reference ||
      to.reference ||
      from.definition.columnForm ||
      to.definition.columnForm ||
      (!moduleField && !restore && !compatible(data[pick].sqlType, types[pick]))
    )
    plans[mode] = { items, blocked, from: from.type, to: to.type }
  }
  const stamp = digest([data, pair.map((r) => r.properties_json), definitions, plans])
  async function apply(pick) {
    const mode = modes[pick],
      i = 1 - pick,
      r = pair[i],
      to = compiled[pick]
    const { rows, table, site, locale, revision, sqlType } = data[i]
    const plan = plans[mode]
    check(!plan.blocked && choice.backup === true)
    const fixes = choice.replacements ?? []
    if (!restore)
      check(Array.isArray(fixes) && fixes.length === plan.items.filter((v) => v.needsInput).length)
    const edits = new Map(fixes.map((f) => [f.id, f.value]))
    const converted = restore
      ? restore.values
      : plan.items.map((item) => {
          if (item.needsInput) check(edits.has(item.id))
          return attempt(to, item.needsInput ? edits.get(item.id) : item.after, true)
        })
    const run = (text, ...args) => sql(i, text, ...args)
    const changed = () => (i ? guard() : check(local.prepare('SELECT changes() n').get().n === 1))
    const assertSql = (condition, ...args) =>
      run('SELECT CASE WHEN ' + condition + " THEN 1 ELSE json_extract('stale migration','$') END", ...args)
    const refScope = moduleField
      ? 'owner_id=?'
      : 'owner_id IN (SELECT id FROM ' + table + ' WHERE module_id=?)'
    assertSql(
      'NOT EXISTS(SELECT 1 FROM cms_index_references WHERE owner_type=? AND field_key=? AND ' +
        refScope +
        ')',
      owner,
      key,
      r.id,
    )
    if (!moduleField) {
      assertSql('(SELECT count(*) FROM ' + table + ')=?', rows.length)
      assertSql(
        'NOT EXISTS(SELECT 1 FROM cms_index_search WHERE field_key=? AND locale<>? AND ' + refScope + ')',
        key,
        locale,
        r.id,
      )
    }
    const backup = crypto.randomUUID()
    run(
      'CREATE TABLE IF NOT EXISTS studio_cms_field_backups (backup_id TEXT NOT NULL,site_id TEXT NOT NULL,module_id TEXT NOT NULL,kind TEXT NOT NULL,field_key TEXT NOT NULL,created_at TEXT NOT NULL,definition_json TEXT NOT NULL,PRIMARY KEY(backup_id))',
    )
    run(
      'CREATE TABLE IF NOT EXISTS studio_cms_field_values (backup_id TEXT NOT NULL,owner_id TEXT NOT NULL,value_json TEXT NOT NULL,PRIMARY KEY(backup_id,owner_id))',
    )
    const results = rows.map((row, n) => [
      row.id,
      digest(moduleField ? converted[n].result : converted[n].encoded),
    ])
    const definition = JSON.stringify({
      before: definitions[i],
      after: definitions[pick],
      sqlType,
      results,
      checksum: digest([definitions[i], definitions[pick], results, rows.map((row) => [row.id, row.raw])]),
      ...(moduleField && { present: Object.hasOwn(parse(r.properties_json), key) }),
    })
    run(
      'INSERT INTO studio_cms_field_backups VALUES(?,?,?,?,?,?,?)',
      backup,
      site,
      r.id,
      kind,
      key,
      new Date().toISOString(),
      definition,
    )
    assertSql(
      'EXISTS(SELECT 1 FROM studio_cms_field_backups WHERE backup_id=? AND site_id=? AND module_id=? AND kind=? AND field_key=? AND definition_json=?)',
      backup,
      site,
      r.id,
      kind,
      key,
      definition,
    )
    for (const row of rows) {
      const raw = JSON.stringify(row.raw)
      run('INSERT INTO studio_cms_field_values VALUES(?,?,?)', backup, row.id, raw)
      assertSql(
        'EXISTS(SELECT 1 FROM studio_cms_field_values WHERE backup_id=? AND owner_id=? AND value_json=?)',
        backup,
        row.id,
        raw,
      )
    }
    if (moduleField) {
      const props = parse(r.properties_json)
      if (restore?.remove) delete props[key]
      else if (Object.hasOwn(props, key) || converted[0].result !== null) props[key] = converted[0].result
      run(
        'UPDATE cms_modules SET properties_json=? WHERE site_id=? AND id=? AND properties_json=? AND revision=?',
        JSON.stringify(props),
        site,
        r.id,
        r.properties_json,
        r.revision,
      )
      changed()
      assertSql(
        'EXISTS(SELECT 1 FROM cms_modules WHERE site_id=? AND id=? AND properties_json=?)',
        site,
        r.id,
        JSON.stringify(props),
      )
      return
    }
    const targetType = types[pick]
    const swap = sqlType !== targetType
    const column = swap ? '"studio_convert_' + backup.replaceAll('-', '') + '"' : name
    if (swap) run('ALTER TABLE ' + table + ' ADD COLUMN ' + column + ' ' + targetType + ' NULL')
    const conn = {
      dialect: 'sqlite',
      prepare: (q) =>
        i ? db.prepare(q) : { bind: (...args) => ({ run: () => local.prepare(q).run(...args) }) },
    }
    for (const [index, row] of rows.entries()) {
      const { encoded } = converted[index]
      const set = [column + '=?'],
        args = [encoded]
      if (revision) set.push('revision=revision+1')
      if ('updated_at' in row) {
        set.push('updated_at=?')
        args.push(new Date().toISOString())
      }
      if ('translation_generation' in row && (compiled[i].locale || to.locale))
        set.push('translation_generation=translation_generation+1', 'translation_attempted_at=NULL')
      run(
        'UPDATE ' +
          table +
          ' SET ' +
          set.join(',') +
          ' WHERE id=? AND module_id=? AND ' +
          name +
          ' IS ? AND EXISTS(SELECT 1 FROM cms_site_entries WHERE entry_id=? AND site_id=?)' +
          (revision ? ' AND revision=?' : ''),
        ...args,
        row.id,
        r.id,
        row.raw,
        row.id,
        site,
        ...(revision ? [row.revision] : []),
      )
      changed()
      assertSql('EXISTS(SELECT 1 FROM ' + table + ' WHERE id=? AND ' + column + ' IS ?)', row.id, encoded)
      run('DELETE FROM cms_index_search WHERE owner_id=? AND field_key=? AND locale=?', row.id, key, locale)
      for (const item of projectFixedSearchFields({ fields: [to] }, owner, { [key]: encoded }, locale, {
        decode,
      }))
        run(
          'INSERT INTO cms_index_search(owner_id,locale,field_key,position,search_text) VALUES(?,?,?,0,?)',
          row.id,
          locale,
          key,
          item.searchText,
        )
      if (revision) {
        const pageId = row.page_id ?? null
        for (const stmt of [
          publicationIntent(conn, {
            siteId: site,
            kind: 'fields',
            moduleId: r.id,
            resourceId: row.id,
            sourceRevision: row.revision + 1,
            before: { pageId },
            after: { pageId, routeVerified: true },
          }),
          ...markEntryLists(conn, r.id, [], [row.id]),
        ]) {
          if (i) batch.push(stmt)
          else stmt.run()
        }
      }
    }
    if (swap) {
      run('ALTER TABLE ' + table + ' DROP COLUMN ' + name)
      run('ALTER TABLE ' + table + ' RENAME COLUMN ' + column + ' TO ' + name)
    }
  }
  return {
    plans,
    stamp,
    apply,
    data,
    original(raw) {
      const field = compiled[1 - restore.side]
      const value = moduleField ? raw : decode(field, raw)
      const result = attempt(field, value, true)
      check(equal(moduleField ? result.result : result.encoded, raw))
      return value
    },
    encodeRestore(value) {
      return attempt(compiled[1 - restore.side], value, true)
    },
  }
}
`
