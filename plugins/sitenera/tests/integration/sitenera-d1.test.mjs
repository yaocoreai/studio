import { entryConflictQuery } from '../../../../tools/sitenera/provision.mjs'
import { createHash } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { databaseTask } from '../../../../tools/sitenera/cloud-database.mjs'

const upstream = process.env.STUDIO_TEST_WEBUNIT
test(
  'WebUnit migrations and repeatable CMS import through a local D1 adapter',
  { skip: !upstream },
  (t) => {
    const cwd = fs.mkdtempSync(join(tmpdir(), 'sitenera-d1-'))
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
    for (const path of [
      'database',
      'packages',
      'apps/service/src',
      'apps/service/scripts/db',
      'apps/sitenera/tests',
      'package.json',
      'tsconfig.json',
    ]) {
      fs.cpSync(join(upstream, path), join(cwd, path), {
        recursive: true,
        filter: (path) =>
          !fs.lstatSync(path).isSymbolicLink() &&
          !/\/(?:\.|node_modules)|\.(?:pem|key|sqlite|db)$/.test(path),
      })
    }
    fs.symlinkSync(join(upstream, 'node_modules'), join(cwd, 'node_modules'), 'dir')
    const proxy = join(cwd, 'apps/sitenera/scripts/maintenance')
    fs.mkdirSync(proxy, { recursive: true })
    fs.writeFileSync(
      join(proxy, 'cloudflare.ts'),
      `
 import {DatabaseSync} from 'node:sqlite'
 export async function openCloudflareProxy(){
 const {default:fs}=await import('node:fs')
 const db=new DatabaseSync('remote.sqlite')
 const STORAGE={
  get:async key=>fs.existsSync('r2')?{etag:'cloud-etag',size:fs.statSync('r2').size,arrayBuffer:()=>fs.readFileSync('r2')}:null,
  put:async(key,bytes,opts)=>{
    if(opts.onlyIf.etagDoesNotMatch!=='*'||opts.httpMetadata.contentType!=='image/png')throw Error('unsafe')
    fs.writeFileSync('r2',bytes,{flag:'wx'})
  }
 }
 function prepare(sql,args=[]){
 const stmt=()=>db.prepare(sql)
 return {bind:(...values)=>prepare(sql,values),first:()=>stmt().get(...args)??null,all:()=>({success:true,results:stmt().all(...args)}),run:()=>({success:true,meta:stmt().run(...args)})}
 }
 const DB={prepare,exec:s=>db.exec(s),batch:statements=>{
 db.exec('BEGIN')
 try{const rows=statements.map(s=>s.all());db.exec('COMMIT');if(fs.existsSync('interrupt'))process.exit(42);return rows}catch(e){db.exec('ROLLBACK');throw e}
 }}
 return {env:{DB,STORAGE,SERVICE_CACHE:{delete:async key=>fs.appendFileSync('invalidated',key+'\\n')}},dispose:()=>db.close()}
 }
 `,
    )
    function run(migrate = false, conflict = false, receipt = false, choice) {
      const output = spawnSync(
        process.execPath,
        [
          '--import',
          './apps/sitenera/tests/register-alias.mjs',
          '--input-type=module',
          '-e',
          databaseTask,
        ],
        {
          cwd,
          encoding: 'utf8',
          input: JSON.stringify(choice),
          timeout: 60000,
          env: {
            ...(choice && {
              STUDIO_SHARED_ENTRIES: '1',
              STUDIO_ENTRY_ACTION: choice.sync ? '' : choice.mode ? 'resolve' : 'compare',
            }),
            HOME: cwd,
            TMPDIR: cwd,
            PATH: process.env.PATH,
            ...(migrate && {
              STUDIO_MEDIA: join(cwd, 'media.json'),
              STUDIO_OBJECTS: cwd,
              STUDIO_LOCAL_DATABASE: join(cwd, 'local.sqlite'),
              STUDIO_TARGET_SITE: 'online',
              STUDIO_HOST: 'north.example',
              ...(receipt && {
                STUDIO_IMPORT_ID: (receipt === true ? 'a' : receipt).repeat(64),
              }),
            }),
          },
        },
      )
      if (conflict) assert.notEqual(output.status, 0)
      else assert.equal(output.status, 0, output.stderr.slice(-1100))
      if (choice && !choice.mode && !choice.sync && !conflict) return JSON.parse(output.stdout)
    }
    run()
    run()
    fs.copyFileSync(join(cwd, 'remote.sqlite'), join(cwd, 'local.sqlite'))
    const remote = new DatabaseSync(join(cwd, 'remote.sqlite')),
      local = new DatabaseSync(join(cwd, 'local.sqlite'))
    t.after(() => {
      local.close()
      remote.close()
    })
    remote.exec(
      "INSERT INTO cms_sites VALUES ('online'); INSERT INTO cms_domains VALUES ('north.example','online')",
    )
    local.exec("INSERT INTO cms_sites VALUES ('local')")
    for (const [db, id] of [
      [local, 'local'],
      [remote, 'online'],
    ]) {
      db.prepare(
        "INSERT INTO cms_modules(id,key,logical_key,site_id,name,group_key,type,route_prefix,status,created_at,updated_at) VALUES (?,?,'page',?,'Pages','pages','page','','active','2026','2026')",
      ).run(id + '-module', id + '-key', id)
      db.prepare(
        "INSERT INTO cms_pages(id,site_id,module_id,route_prefix,route_key,route_path,template_key,status,created_at,updated_at) VALUES (?,?,?,'','home','/','page','active','2026','2026')",
      ).run(id + '-home', id, id + '-module')
    }
    local.exec(
      "INSERT INTO cms_pages(id,site_id,module_id,route_prefix,route_key,route_path,template_key,status,created_at,updated_at) VALUES ('about','local','local-module','','about','/about','page','active','2026','2026'); INSERT INTO cms_page_locales(page_id,locale,content_json) VALUES ('about','en','{}'); INSERT INTO cms_seo_pages(page_id,include_in_sitemap) VALUES ('about',1)",
    )
    const insert = (key, value) =>
      local
        .prepare(
          "INSERT INTO cms_custom_data(id,site_id,key,name,schema_json,value_json,created_at,updated_at) VALUES (?,'local',?,?,'{}',?,'2025','2025')",
        )
        .run(key, key, key, value)
    for (const [db, id] of [
      [local, 'local'],
      [remote, 'online'],
    ]) {
      db.prepare(
        "INSERT INTO cms_modules(id,key,logical_key,site_id,name,group_key,type,route_prefix,status,created_at,updated_at) VALUES (?,?,'news',?,'News','news','model','news','active','2026','2026')",
      ).run(id + '-news', id, id)
      db.prepare("UPDATE cms_modules SET fixed_schema_json=? WHERE type='model'").run(
        JSON.stringify({
          key: id,
          entryProperties: [{ key: 'title2', type: 'text' }],
        }),
      )
      db.exec(
        'CREATE TABLE cms_entry_' + id + '(id TEXT PRIMARY KEY,module_id TEXT,field_title2 TEXT)',
      )
    }
    local.exec(
      "INSERT INTO cms_site_entries VALUES('story','local'); INSERT INTO cms_entry_local VALUES('story','local-news','News'); INSERT INTO cms_index_search VALUES('story','en','title',0,'news')",
    )
    local.exec(
      "ALTER TABLE cms_entry_local ADD COLUMN field_subtitle TEXT;UPDATE cms_entry_local SET field_subtitle='Extra'",
    )
    remote.exec(
      "ALTER TABLE cms_entry_online ADD COLUMN field_exclusive TEXT;INSERT INTO cms_entry_online VALUES('existing','online-news','Online','Keep');INSERT INTO cms_site_entries VALUES('existing','online')",
    )
    for (const [db, key, field] of [
      [local, 'local', 'subtitle'],
      [remote, 'online', 'exclusive'],
    ]) {
      db.prepare("UPDATE cms_modules SET fixed_schema_json=? WHERE type='model'").run(
        JSON.stringify({
          key,
          entryProperties: [
            { key: 'title2', type: 'text', label: key },
            { key: field, type: 'text' },
          ],
        }),
      )
    }
    local
      .prepare(
        "INSERT INTO cms_modules(id,key,logical_key,site_id,name,group_key,type,route_prefix,status,created_at,updated_at,fixed_schema_json,parent_key) VALUES ('new','mlocal','products','local','Products','news','model','products','active','2026','2026',?,'local')",
      )
      .run(
        JSON.stringify({
          key: 'mlocal',
          moduleProperties: [{ key: 'heading', type: 'text' }],
          entryProperties: [{ key: 'product-title', type: 'text' }],
        }),
      )
    local.exec(
      "CREATE TABLE cms_entry_mlocal(id TEXT PRIMARY KEY,module_id TEXT,created_at TEXT,updated_at TEXT,status TEXT,[field_product-title] TEXT);INSERT INTO cms_site_entries VALUES('product','local'); INSERT INTO cms_entry_mlocal VALUES('product','new','2026','2026','active','Demo')",
    )
    const hash = (data) => createHash('sha256').update(data).digest('hex')
    const bytes = Buffer.from([137, 80, 78, 71, 0, 255, 1])
    const key = 'default/uploads/11111111-2222-4333-8444-555555555555'
    const trailer = Buffer.from(JSON.stringify({ key, etag: hash(bytes) }))
    const size = Buffer.alloc(4)
    size.writeUInt32BE(trailer.length)
    const record = Buffer.concat([bytes, trailer, size])
    fs.writeFileSync(join(cwd, hash(key)), record)
    fs.writeFileSync(join(cwd, 'media.json'), JSON.stringify({ [hash(key)]: hash(record) }))
    local
      .prepare(
        "INSERT INTO storage_objects(id,storage_key,object_key,content_type,size,etag,created_at,updated_at) VALUES ('obj','default',?,'image/png',?,?,'2026','2026')",
      )
      .run(key, bytes.length, hash(bytes))
    local
      .prepare(
        "INSERT INTO storage_entries(id,storage_key,entry_kind,object_key,mount_key,logical_path,visibility,asset_state,created_at,updated_at) VALUES ('asset','default','file',?,'asset-local','a.png','public','ready','2026','2026')",
      )
      .run(key)
    local.exec(
      "INSERT INTO storage_entries(id,storage_key,entry_kind,object_key,mount_key,logical_path,visibility,asset_state,created_at,updated_at) VALUES ('hidden','default','file','secret','asset-local','private.png','private','ready','2026','2026')",
    )
    fs.writeFileSync(join(cwd, 'r2'), 'existing')
    run(true, true)
    assert.equal(fs.readFileSync(join(cwd, 'r2'), 'utf8'), 'existing')
    assert.equal(remote.prepare('SELECT count(*) n FROM cms_site_entries').get().n, 1)
    fs.unlinkSync(join(cwd, 'r2'))
    insert('example', '{"ok":1}')
    run(true, false, true)
    assert.equal(
      local.prepare("SELECT field_title2 FROM cms_entry_local WHERE id='existing'").get()
        .field_title2,
      'Online',
    )
    remote.exec("UPDATE cms_entry_online SET field_title2='Online edit' WHERE id='story'")
    run(true)
    const localEntry = () => local.prepare("SELECT * FROM cms_entry_local WHERE id='story'").get()
    assert.equal(localEntry().field_title2, 'Online edit')
    assert.match(fs.readFileSync(join(cwd, 'invalidated'), 'utf8'), /cms:catalog:online/)

    assert.deepEqual(fs.readFileSync(join(cwd, 'r2')), bytes)
    assert.equal(remote.prepare('SELECT etag FROM storage_objects').get().etag, 'cloud-etag')
    const news = remote.prepare("SELECT * FROM cms_modules WHERE logical_key='news'").get()
    assert.equal(news.revision, 2)
    const fields = JSON.parse(news.fixed_schema_json).entryProperties
    assert.deepEqual(
      fields.map((f) => f.key),
      ['title2', 'exclusive', 'subtitle'],
    )
    assert.equal(fields[0].label, 'online')
    const schemaOf = (db, name = 'news') =>
      JSON.parse(
        db.prepare('SELECT fixed_schema_json FROM cms_modules WHERE logical_key=?').get(name)
          .fixed_schema_json,
      )
    const changeSchema = (db, fn, name = 'news') => {
      const value = schemaOf(db, name)
      fn(value)
      db.prepare(
        'UPDATE cms_modules SET fixed_schema_json=?,revision=revision+1 WHERE logical_key=?',
      ).run(JSON.stringify(value), name)
    }
    const schemaIssue = (entry, field, model = 'news') => ({ entry, field, model })
    const inspectSchema = (issue) => run(true, false, false, issue)
    const selectSchema = (issue, mode, version, fail = false) =>
      run(true, fail, false, { ...issue, mode, version })
    const label = schemaIssue('@entry', 'title2')
    const labels = inspectSchema(label)
    assert.equal(labels.local.label, 'local')
    assert.equal(labels.online.label, 'online')
    selectSchema(label, 'online', labels.version)
    assert.equal(schemaOf(local).entryProperties[0].label, 'online')
    assert.equal(
      local.prepare("SELECT field_exclusive FROM cms_entry_local WHERE id='existing'").get()
        .field_exclusive,
      'Keep',
    )
    assert.equal(
      remote.prepare("SELECT field_exclusive FROM cms_entry_online WHERE id='existing'").get()
        .field_exclusive,
      'Keep',
    )
    assert.equal(
      remote.prepare("SELECT field_subtitle FROM cms_entry_online WHERE id='story'").get()
        .field_subtitle,
      'Extra',
    )
    const created = remote.prepare("SELECT * FROM cms_modules WHERE logical_key='products'").get()
    assert.equal(created.parent_key, 'online')
    assert.match(created.key, /^m[a-f0-9]{32}$/)
    assert.equal(JSON.parse(created.fixed_schema_json).key, created.key)
    assert.equal(
      remote.prepare('SELECT [field_product-title] AS title FROM cms_entry_' + created.key).get()
        .title,
      'Demo',
    )
    assert.equal(remote.prepare('SELECT count(*) n FROM cms_site_entries').get().n, 3)
    const originalSchema = remote
      .prepare("SELECT fixed_schema_json FROM cms_modules WHERE logical_key='news'")
      .get().fixed_schema_json
    remote.exec("UPDATE cms_modules SET fixed_schema_json='[]' WHERE logical_key='news'")
    run(true, true)
    remote
      .prepare("UPDATE cms_modules SET fixed_schema_json=? WHERE logical_key='news'")
      .run(originalSchema)
    assert.equal(
      remote.prepare('SELECT module_id FROM cms_entry_online').get().module_id,
      'online-news',
    )
    assert.equal(remote.prepare('SELECT site_id FROM cms_site_entries').get().site_id, 'online')
    assert.equal(remote.prepare('SELECT count(*) n FROM storage_entries').get().n, 1)
    assert.equal(
      remote.prepare('SELECT mount_key FROM storage_entries').get().mount_key,
      'asset-online',
    )
    assert.equal(
      remote.prepare("SELECT field_title2 FROM cms_entry_online WHERE id='story'").get()
        .field_title2,
      'Online edit',
    )
    assert.equal(
      remote.prepare("SELECT id FROM cms_pages WHERE route_path='/'").get().id,
      'online-home',
    )
    assert.equal(
      remote.prepare("SELECT module_id FROM cms_pages WHERE route_path='/about'").get().module_id,
      'online-module',
    )
    assert.equal(remote.prepare('SELECT locale FROM cms_page_locales').get().locale, 'en')
    assert.equal(
      remote.prepare('SELECT include_in_sitemap FROM cms_seo_pages').get().include_in_sitemap,
      1,
    )
    const row = remote
      .prepare("SELECT site_id,value_json FROM cms_custom_data WHERE id='example'")
      .get()
    assert.equal(row.site_id, 'online')
    assert.equal(row.value_json, '{"ok":1}')
    insert('extra', '{}')
    remote.exec("UPDATE cms_custom_data SET value_json='{}' WHERE id='example'")
    run(true, false, true)
    assert.equal(remote.prepare('SELECT count(*) n FROM studio_cms_imports').get().n, 1)
    run(true, true)
    assert.equal(remote.prepare('SELECT count(*) n FROM cms_custom_data').get().n, 1)
    local.exec(
      "UPDATE cms_pages SET remark='New local title' WHERE id='about'; UPDATE cms_custom_data SET value_json='{}' WHERE id='extra'",
    )
    remote.exec("UPDATE cms_page_locales SET content_json='{}',revision=8 WHERE page_id='about'")
    run(true, false, 'b')
    assert.equal(
      remote.prepare("SELECT remark FROM cms_pages WHERE id='about'").get().remark,
      'New local title',
    )
    assert.equal(
      remote.prepare("SELECT revision FROM cms_page_locales WHERE page_id='about'").get().revision,
      8,
    )
    assert.equal(
      remote.prepare("SELECT value_json FROM cms_custom_data WHERE id='example'").get().value_json,
      '{}',
    )
    assert.equal(remote.prepare('SELECT count(*) n FROM cms_custom_data').get().n, 2)
    remote.exec("DELETE FROM cms_custom_data WHERE id='extra'")
    run(true, false, 'c')
    assert.equal(remote.prepare('SELECT count(*) n FROM cms_custom_data').get().n, 1)
    // A different model field can advance while an online edit is retained.
    for (const [db, key] of [
      [local, 'local'],
      [remote, 'online'],
    ]) {
      db.exec(
        'ALTER TABLE cms_entry_' +
          key +
          ' ADD COLUMN revision INTEGER NOT NULL DEFAULT 1; ALTER TABLE cms_entry_' +
          key +
          ' ADD COLUMN updated_at TEXT',
      )
    }
    local.exec(
      "UPDATE cms_entry_local SET field_subtitle='Updated' WHERE id='story'; INSERT INTO cms_index_search VALUES ('story','en','subtitle',0,'Updated')",
    )
    remote.exec("INSERT INTO cms_index_search VALUES ('story','en','title2',0,'Online edit')")
    const entry = () => remote.prepare("SELECT * FROM cms_entry_online WHERE id='story'").get()
    const sync = () =>
      remote
        .prepare(
          "SELECT fields_json,conflicts_json FROM studio_cms_entry_sync WHERE entry_id='story'",
        )
        .get()
    const epoch = () =>
      remote.prepare("SELECT entry_epoch FROM cms_modules WHERE id='online-news'").get().entry_epoch
    const startEpoch = epoch()
    run(true, false, 'd')
    assert.equal(epoch(), startEpoch + 1)
    assert.equal(entry().field_title2, 'Online edit')
    assert.equal(entry().field_subtitle, 'Updated')
    assert.equal(entry().revision, 2)
    assert.equal(sync().conflicts_json, '[]')
    assert.equal(
      remote.prepare("SELECT search_text FROM cms_index_search WHERE field_key='subtitle'").get()
        .search_text,
      'Updated',
    )
    assert.equal(
      remote
        .prepare("SELECT count(*) n FROM queue_job_records WHERE job_key='cms.content.refresh'")
        .get().n,
      1,
    )
    remote.exec("UPDATE cms_entry_online SET field_title2='Online changed' WHERE id='story'")
    // Both changed title2, only local changed subtitle. Never copy the losing search index.
    local.exec(
      "UPDATE cms_entry_local SET field_title2='Local edit', field_subtitle=NULL WHERE id='story'; DELETE FROM cms_index_search WHERE field_key='subtitle'; INSERT INTO cms_index_search VALUES ('story','en','title2',0,'Local edit')",
    )
    run(true, false, 'e')
    assert.equal(entry().field_title2, 'Online changed')
    assert.equal(entry().field_subtitle, null)
    assert.equal(entry().revision, 3)
    assert.equal(sync().conflicts_json, '["title2"]')
    const report = () =>
      remote.prepare(entryConflictQuery).all('online', hash(JSON.stringify('local')))
    assert.deepEqual(
      report().map((r) => [r.model, r.entry, r.field, r.total]),
      [['news', 'story', 'title2', 1]],
    )
    assert.equal(remote.prepare(entryConflictQuery).all('online', hash('wrong-site')).length, 0)
    assert(!sync().fields_json.includes('Local edit'))
    assert.equal(
      remote.prepare("SELECT search_text FROM cms_index_search WHERE field_key='title2'").get()
        .search_text,
      'Online edit',
    )
    assert.equal(
      remote.prepare("SELECT count(*) n FROM cms_index_search WHERE field_key='subtitle'").get().n,
      0,
    )
    run(true, false, 'f')
    assert.equal(sync().conflicts_json, '["title2"]')
    assert.equal(entry().revision, 3)
    const field = { model: 'news', entry: 'story', field: 'title2' }
    const compare = () => run(true, false, false, field)
    const first = compare()
    assert.equal(first.local, 'Local edit')
    assert.equal(first.online, 'Online changed')
    const resolve = (mode, version, value, fail = false) =>
      run(true, fail, false, { ...field, mode, version, value })
    local.exec("UPDATE cms_entry_local SET field_title2='Changed again' WHERE id='story'")
    resolve('online', first.version, null, true)
    assert.equal(localEntry().field_title2, 'Changed again')
    resolve('online', compare().version)
    assert.equal(localEntry().field_title2, 'Online changed')
    assert.equal(localEntry().revision, 2)
    run(true, false, '1')
    assert.equal(sync().conflicts_json, '[]')
    assert.equal(entry().revision, 3)
    assert.equal(report().length, 0)
    // An optimistic revision failure rolls the receipt and ancestor back together.
    local.exec("UPDATE cms_entry_local SET field_title2='After resolution' WHERE id='story'")
    remote.exec(
      'CREATE TRIGGER refuse_entry BEFORE UPDATE ON cms_entry_online BEGIN SELECT RAISE(IGNORE); END',
    )
    run(true, true, '2')
    assert.equal(entry().field_title2, 'Online changed')
    remote.exec('DROP TRIGGER refuse_entry')
    run(true, false, '2')
    assert.equal(entry().field_title2, 'After resolution')
    assert.equal(entry().revision, 4)
    function collide() {
      local.exec("UPDATE cms_entry_local SET field_title2='Mine' WHERE id='story'")
      remote.exec("UPDATE cms_entry_online SET field_title2='Theirs' WHERE id='story'")
      run(true, false, '3')
      return compare().version
    }
    resolve('local', collide())
    assert.equal(entry().field_title2, 'Mine')
    local.exec("UPDATE cms_entry_local SET field_title2='Draft' WHERE id='story'")
    remote.exec("UPDATE cms_entry_online SET field_title2='Updated' WHERE id='story'")
    run(true, false, '4')
    const version = compare().version
    resolve('manual', version, {}, true)
    resolve('manual', version, 'Combined')
    assert.equal(entry().field_title2, 'Combined')
    assert.equal(localEntry().field_title2, 'Combined')
    remote.exec("UPDATE cms_entry_online SET field_title2='Recover' WHERE id='story'")
    fs.writeFileSync(join(cwd, 'interrupt'), '')
    run(true, true, '5')
    assert.equal(localEntry().field_title2, 'Combined')
    fs.unlinkSync(join(cwd, 'interrupt'))
    run(true, false, '5')
    assert.equal(localEntry().field_title2, 'Recover')
    const revision = localEntry().revision
    run(true, false, '5')
    assert.equal(localEntry().revision, revision)
    assert.equal(report().length, 0)

    const syncEntries = () => run(true, false, false, { sync: true })
    const findEntry = (db, key, id) =>
      db.prepare('SELECT * FROM cms_entry_' + key + ' WHERE id=?').get(id)
    const add = (db, key, id) =>
      db.exec(
        "INSERT INTO cms_site_entries VALUES('" +
          id +
          "','" +
          key +
          "'); INSERT INTO cms_entry_" +
          key +
          "(id,module_id,field_title2) VALUES('" +
          id +
          "','" +
          key +
          "-news','Added')",
      )
    const erase = (db, key, id) =>
      db.exec(
        "DELETE FROM cms_site_entries WHERE entry_id='" +
          id +
          "';DELETE FROM cms_entry_" +
          key +
          " WHERE id='" +
          id +
          "'",
      )
    add(local, 'local', 'from-local')
    add(remote, 'online', 'from-online')
    syncEntries()
    assert.equal(findEntry(remote, 'online', 'from-local').field_title2, 'Added')
    assert.equal(findEntry(local, 'local', 'from-online').field_title2, 'Added')
    erase(local, 'local', 'from-local')
    erase(remote, 'online', 'from-online')
    syncEntries()
    assert(!findEntry(remote, 'online', 'from-local'))
    assert(!findEntry(local, 'local', 'from-online'))
    syncEntries()
    assert.equal(report().length, 0)
    erase(remote, 'online', 'story')
    local.exec("UPDATE cms_entry_local SET field_title2='Keep' WHERE id='story'")
    syncEntries()
    assert.equal(report()[0].field, '@delete')
    const deletion = { ...field, field: '@delete' }
    const preview = () => run(true, false, false, deletion)
    const decide = (mode, version, fail = false) =>
      run(true, fail, false, { ...deletion, mode, version })
    const before = preview()
    assert.equal(before.online, null)
    assert.equal(before.local.fields.title2, 'Keep')
    local.exec("UPDATE cms_entry_local SET field_title2='Keep 2' WHERE id='story'")
    decide('online', before.version, true)
    decide('local', preview().version)
    assert.equal(entry().field_title2, 'Keep 2')
    erase(local, 'local', 'story')
    remote.exec("UPDATE cms_entry_online SET field_title2='Changed' WHERE id='story'")
    syncEntries()
    assert.equal(entry().field_title2, 'Changed')
    assert.equal(report()[0].field, '@delete')
    decide('local', preview().version)
    assert(!entry())
    syncEntries()
    assert(!localEntry())
    assert.equal(report().length, 0)

    // Lose the reply after D1 commits but before SQLite commits.
    add(remote, 'online', 'pending')
    const interrupt = () => {
      fs.writeFileSync(join(cwd, 'interrupt'), '')
      run(true, true, false, { sync: true })
      fs.unlinkSync(join(cwd, 'interrupt'))
    }
    interrupt()
    assert(!findEntry(local, 'local', 'pending'))
    syncEntries()
    assert.equal(findEntry(local, 'local', 'pending').field_title2, 'Added')
    erase(remote, 'online', 'pending')
    interrupt()
    assert(findEntry(local, 'local', 'pending'))
    syncEntries()
    assert(!findEntry(local, 'local', 'pending'))
    // Dependency checks must survive an explicit delete decision.
    add(local, 'local', 'story')
    syncEntries()
    erase(local, 'local', 'story')
    remote.exec(
      "ALTER TABLE cms_entry_online ADD COLUMN parent_entry_id TEXT;UPDATE cms_entry_online SET parent_entry_id='story' WHERE id='existing'",
    )
    syncEntries()
    assert.equal(report()[0].field, '@delete')
    decide('local', preview().version, true)
    assert(entry())
    remote.exec(
      "UPDATE cms_entry_online SET parent_entry_id=NULL;INSERT INTO cms_index_references(owner_type,owner_id,field_key,locale,path,resource_type,resource_id,reference_key) VALUES ('siteModuleEntry','existing','related','en','x','module','story','news')",
    )
    decide('local', preview().version, true)
    assert(entry())
    decide('online', preview().version)
    assert(localEntry())
    erase(local, 'local', 'story')
    erase(remote, 'online', 'story')
    syncEntries()
    assert(!sync())
    assert.equal(report().length, 0)

    local.exec('ALTER TABLE cms_entry_local ADD COLUMN sort_order INTEGER DEFAULT 0')
    remote.exec('ALTER TABLE cms_entry_online ADD COLUMN sort_order INTEGER DEFAULT 0')
    add(remote, 'online', 'story')
    syncEntries()
    local.exec("UPDATE cms_entry_local SET sort_order=8 WHERE id='story'")
    syncEntries()
    erase(remote, 'online', 'story')
    syncEntries()
    assert.equal(report()[0].field, '@delete')
    assert.equal(preview().local.sortOrder, 8)
    decide('local', preview().version)
    assert.equal(entry().sort_order, 8)

    remote.exec(
      "ALTER TABLE cms_entry_online ADD COLUMN field_caption TEXT;UPDATE cms_entry_online SET field_caption='From D1' WHERE id='story'",
    )
    changeSchema(remote, (s) => s.entryProperties.push({ key: 'caption', type: 'text' }))
    changeSchema(local, (s) => (s.moduleProperties = [{ key: 'summary', type: 'text' }]))
    syncEntries()
    assert.equal(localEntry().field_caption, 'From D1')
    assert.equal(schemaOf(remote).moduleProperties[0].key, 'summary')
    remote.exec(
      "UPDATE cms_modules SET name='Online news',revision=revision+1 WHERE logical_key='news'",
    )
    changeSchema(local, (s) => (s.entryProperties[0].label = 'New title'))
    syncEntries()
    assert.equal(
      local.prepare("SELECT name FROM cms_modules WHERE logical_key='news'").get().name,
      'Online news',
    )
    assert.equal(schemaOf(remote).entryProperties[0].label, 'New title')
    for (const db of [local, remote])
      changeSchema(db, (s) => (s.entryProperties[0].label = db === local ? 'Mine' : 'Theirs'))
    syncEntries()
    const outdated = inspectSchema(label)
    changeSchema(remote, (s) => (s.entryProperties[0].label = 'Latest'))
    selectSchema(label, 'local', outdated.version, true)
    selectSchema(label, 'local', inspectSchema(label).version)
    assert.equal(schemaOf(remote).entryProperties[0].label, 'Mine')
    changeSchema(
      remote,
      (s) => (s.entryProperties = s.entryProperties.filter((f) => f.key !== 'caption')),
    )
    syncEntries()
    const removed = schemaIssue('@entry', 'caption')
    assert.equal(inspectSchema(removed).online, null)
    selectSchema(removed, 'online', inspectSchema(removed).version, true)
    selectSchema(removed, 'local', inspectSchema(removed).version)
    assert.equal(entry().field_caption, 'From D1')
    changeSchema(local, (s) => (s.moduleProperties = []))
    syncEntries()
    const summary = schemaIssue('@module', 'summary')
    selectSchema(summary, 'local', inspectSchema(summary).version)
    assert.equal(schemaOf(remote).moduleProperties.length, 0)
    remote
      .prepare(
        "INSERT INTO cms_modules(id,key,logical_key,parent_key,site_id,name,group_key,type,route_prefix,status,created_at,updated_at,fixed_schema_json) VALUES('books-id','books','books','online','online','Books','news','model','books','active','2026','2026',?)",
      )
      .run(JSON.stringify({ key: 'books', entryProperties: [{ key: 'author', type: 'text' }] }))
    remote.exec(
      "CREATE TABLE cms_entry_books(id TEXT PRIMARY KEY,module_id TEXT,field_author TEXT,status TEXT,created_at TEXT,updated_at TEXT);INSERT INTO cms_entry_books VALUES('book','books-id','Ada','active','2026','2026');INSERT INTO cms_site_entries VALUES('book','online')",
    )
    interrupt()
    syncEntries()
    const books = local.prepare("SELECT * FROM cms_modules WHERE logical_key='books'").get()
    assert.equal(books.parent_key, 'local')
    assert.equal(
      local.prepare('SELECT field_author FROM cms_entry_' + books.key).get().field_author,
      'Ada',
    )
    local.exec(
      "DELETE FROM cms_modules WHERE logical_key='books'; DELETE FROM cms_site_entries WHERE entry_id='book';DROP TABLE cms_entry_" +
        books.key,
    )
    syncEntries()
    const drop = schemaIssue('@model', 'delete', 'books')
    assert.equal(inspectSchema(drop).local, null)
    selectSchema(drop, 'local', inspectSchema(drop).version, true)
    selectSchema(drop, 'online', inspectSchema(drop).version)
    syncEntries()
    assert.equal(
      remote.prepare('SELECT field_author FROM cms_entry_books').get().field_author,
      'Ada',
    )
    assert.equal(
      local.prepare('SELECT field_author FROM cms_entry_' + books.key).get().field_author,
      'Ada',
    )
    assert.equal(report().length, 0)
    remote.exec(
      "UPDATE cms_modules SET parent_key=NULL,group_key='books',revision=revision+1 WHERE logical_key='books'",
    )
    syncEntries()
    assert.equal(
      local.prepare("SELECT parent_key FROM cms_modules WHERE logical_key='books'").get()
        .parent_key,
      null,
    )
    // No field data can be discarded by restoring an empty column.
    changeSchema(
      local,
      (s) => (s.entryProperties = s.entryProperties.filter((f) => f.key !== 'caption')),
    )
    local.exec('UPDATE cms_entry_local SET field_caption=NULL')
    syncEntries()
    selectSchema(removed, 'online', inspectSchema(removed).version)
    syncEntries()
    assert.equal(localEntry().field_caption, 'From D1')
    assert.equal(entry().field_caption, 'From D1')
    // An empty model can be removed only after review.
    remote
      .prepare(
        "INSERT INTO cms_modules(id,key,logical_key,site_id,name,group_key,type,route_prefix,status,created_at,updated_at,fixed_schema_json) VALUES('empty-id','empty','empty','online','Empty','empty','model','empty','active','2026','2026',?)",
      )
      .run(JSON.stringify({ key: 'empty' }))
    syncEntries()
    remote.exec("DELETE FROM cms_modules WHERE logical_key='empty'")
    syncEntries()
    const empty = schemaIssue('@model', 'delete', 'empty')
    selectSchema(empty, 'online', inspectSchema(empty).version)
    assert(!local.prepare("SELECT 1 FROM cms_modules WHERE logical_key='empty'").get())
    syncEntries()
    assert.equal(report().length, 0)

    // A change of SQL affinity needs explicit conversion on the other side.
    const setType = (db, type) =>
      changeSchema(db, (s) => (s.entryProperties.find((f) => f.key === 'caption').type = type))
    const migrateField = (issue, mode, version, replacements = [], fail = false) =>
      run(true, fail, false, { ...issue, mode, version, replacements, backup: true })
    local.exec(
      "UPDATE cms_entry_local SET field_caption=CASE WHEN id='story' THEN '12.5' ELSE 'not numeric' END",
    )
    remote.exec(
      "ALTER TABLE cms_entry_online DROP COLUMN field_caption;ALTER TABLE cms_entry_online ADD COLUMN field_caption REAL;UPDATE cms_entry_online SET field_caption=CASE WHEN id='story' THEN 12.5 ELSE 7 END",
    )
    setType(remote, 'number')
    syncEntries()
    const firstPlan = inspectSchema(removed)
    const rowsToConvert = firstPlan.migration.online.items
    assert.equal(rowsToConvert.find((v) => v.id === 'story').after, 12.5)
    assert.equal(rowsToConvert.find((v) => v.id === 'existing').needsInput, true)
    assert.equal(localEntry().field_caption, '12.5')
    selectSchema(removed, 'online', firstPlan.version, true)
    migrateField(removed, 'online', firstPlan.version, [], true)
    migrateField(removed, 'online', firstPlan.version, [{ id: 'existing', value: 'invalid' }], true)
    const fixes = [{ id: 'existing', value: 7 }]
    remote.exec("UPDATE cms_entry_online SET field_caption=13 WHERE id='story'")
    migrateField(removed, 'online', firstPlan.version, fixes, true)
    remote.exec("UPDATE cms_entry_online SET field_caption=12.5 WHERE id='story'")
    const conversionVersion = inspectSchema(removed).version
    local.exec(
      "CREATE TRIGGER refuse_conversion BEFORE UPDATE ON cms_entry_local WHEN OLD.id='story' BEGIN SELECT RAISE(ABORT,'stop'); END",
    )
    migrateField(removed, 'online', conversionVersion, fixes, true)
    assert.equal(localEntry().field_caption, '12.5')
    assert.equal(findEntry(local, 'local', 'existing').field_caption, 'not numeric')
    assert(
      !local
        .prepare('PRAGMA table_info(cms_entry_local)')
        .all()
        .some((c) => c.name.startsWith('studio_convert')),
    )
    local.exec('DROP TRIGGER refuse_conversion')
    migrateField(removed, 'online', conversionVersion, fixes)
    assert.equal(localEntry().field_caption, 12.5)
    assert.equal(findEntry(local, 'local', 'existing').field_caption, 7)
    assert.equal(
      local
        .prepare("SELECT value_json FROM studio_cms_field_values WHERE owner_id='existing'")
        .get().value_json,
      '"not numeric"',
    )
    assert.equal(local.prepare('SELECT count(*) n FROM studio_cms_field_backups').get().n, 1)
    syncEntries()
    assert.equal(report().length, 0)
    local.exec(
      "ALTER TABLE cms_entry_local DROP COLUMN field_caption;ALTER TABLE cms_entry_local ADD COLUMN field_caption TEXT;UPDATE cms_entry_local SET field_caption=CASE WHEN id='story' THEN '12.5' ELSE '7' END",
    )
    setType(local, 'text')
    syncEntries()
    const reverse = inspectSchema(removed)
    remote.exec(
      "CREATE TRIGGER reject_schema BEFORE UPDATE ON cms_modules WHEN OLD.id='online-news' BEGIN SELECT RAISE(ABORT,'rollback'); END",
    )
    migrateField(removed, 'local', reverse.version, [], true)
    assert.equal(entry().field_caption, 12.5)
    remote.exec('DROP TRIGGER reject_schema')
    migrateField(removed, 'local', reverse.version)
    assert.equal(entry().field_caption, '12.5')
    assert.equal(remote.prepare('SELECT count(*) n FROM studio_cms_field_backups').get().n, 1)
    changeSchema(local, (s) => (s.moduleProperties = [{ key: 'enabled', type: 'switch' }]))
    changeSchema(remote, (s) => (s.moduleProperties = [{ key: 'enabled', type: 'text' }]))
    remote
      .prepare("UPDATE cms_modules SET properties_json=? WHERE logical_key='news'")
      .run(JSON.stringify({ enabled: 'false', other: 'keep' }))
    syncEntries()
    const enabled = schemaIssue('@module', 'enabled')
    const modulePlan = inspectSchema(enabled)
    assert.equal(modulePlan.migration.local.items[0].after, false)
    remote.exec(
      'CREATE TRIGGER skip_backup BEFORE INSERT ON studio_cms_field_values BEGIN SELECT RAISE(IGNORE); END',
    )
    migrateField(enabled, 'local', modulePlan.version, [], true)
    assert.equal(
      JSON.parse(
        remote.prepare("SELECT properties_json FROM cms_modules WHERE logical_key='news'").get()
          .properties_json,
      ).enabled,
      'false',
    )
    remote.exec('DROP TRIGGER skip_backup')
    migrateField(enabled, 'local', modulePlan.version)
    assert.deepEqual(
      JSON.parse(
        remote.prepare("SELECT properties_json FROM cms_modules WHERE logical_key='news'").get()
          .properties_json,
      ),
      { enabled: false, other: 'keep' },
    )

    const history = (side) => run(true, false, false, { history: 'list', side })
    const previewBackup = (side, id, fail = false) =>
      run(true, fail, false, { history: 'preview', side, id })
    const restoreBackup = (
      side,
      id,
      version,
      decisions = [],
      fail = false,
      acceptDefinition = false,
    ) =>
      run(true, fail, false, {
        history: 'restore',
        mode: 'restore',
        side,
        id,
        version,
        decisions,
        backup: true,
        acceptDefinition,
      })
    const localList = history('local'),
      onlineList = history('online')
    assert.equal(localList.length, 1)
    assert.equal(onlineList.length, 2)
    const flag = onlineList.find((b) => b.field === 'enabled').id
    previewBackup('local', flag, true)
    const prevFlag = previewBackup('online', flag)
    assert.equal(prevFlag.items[0].conflict, false)
    restoreBackup('online', flag, prevFlag.version)
    assert.equal(
      JSON.parse(
        remote.prepare("SELECT properties_json FROM cms_modules WHERE logical_key='news'").get()
          .properties_json,
      ).enabled,
      'false',
    )
    assert.equal(history('online').length, 3)
    const amount = onlineList.find((b) => b.field === 'caption').id
    const snapshot = previewBackup('online', amount)
    assert.equal(snapshot.items.find((v) => v.id === 'story').original, 12.5)
    remote.exec("UPDATE cms_entry_online SET field_caption='15' WHERE id='story'")
    restoreBackup('online', amount, snapshot.version, [], true)
    const edited = previewBackup('online', amount)
    assert.equal(edited.items.find((v) => v.id === 'story').conflict, true)
    restoreBackup('online', amount, edited.version, [], true)
    assert.equal(entry().field_caption, '15')
    const keep = [{ id: 'story', mode: 'keep' }]
    remote.exec(
      "CREATE TRIGGER abort_history BEFORE UPDATE ON cms_modules WHEN OLD.id='online-news' BEGIN SELECT RAISE(ABORT,'rollback'); END",
    )
    restoreBackup('online', amount, edited.version, keep, true)
    assert.equal(history('online').length, 3)
    remote.exec('DROP TRIGGER abort_history')
    restoreBackup('online', amount, edited.version, keep)
    assert.equal(entry().field_caption, 15)
    assert.equal(localEntry().field_caption, '12.5')
    assert.equal(history('online').length, 4)
    const localId = localList[0].id
    const old = previewBackup('local', localId)
    assert(old.changed)
    restoreBackup('local', localId, old.version, [], true)
    const choices = old.items.map((v) => ({ id: v.id, mode: 'original' }))
    restoreBackup('local', localId, old.version, choices, false, true)
    assert.equal(findEntry(local, 'local', 'existing').field_caption, 'not numeric')
    assert.equal(entry().field_caption, 15)
    assert.equal(history('local').length, 2)
    const undo = history('online').find((v) => v.field === 'caption' && v.id !== amount)
    erase(remote, 'online', 'existing')
    add(remote, 'online', 'later')
    remote.exec("UPDATE cms_entry_online SET field_caption=27 WHERE id='later'")
    const newRows = previewBackup('online', undo.id)
    assert.deepEqual(newRows.deleted, ['existing'])
    assert.equal(newRows.items.find((row) => row.id === 'later').keep, '27')
    restoreBackup('online', undo.id, newRows.version)
    assert.equal(findEntry(remote, 'online', 'later').field_caption, '27')
    assert(!findEntry(remote, 'online', 'existing'))
    remote
      .prepare("UPDATE studio_cms_field_values SET value_json='null' WHERE backup_id=?")
      .run(undo.id)
    previewBackup('online', undo.id, true)
    local
      .prepare(
        "UPDATE studio_cms_field_backups SET definition_json=json_remove(definition_json,'$.results','$.checksum') WHERE backup_id=?",
      )
      .run(localId)
    local.exec("UPDATE cms_entry_local SET field_caption='changed' WHERE id='story'")
    assert(previewBackup('local', localId).items.find((v) => v.id === 'story').conflict)
  },
)
