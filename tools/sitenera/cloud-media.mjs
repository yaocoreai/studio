import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { regular } from './source.mjs'

export const mediaQuery =
  "SELECT id,storage_key,entry_kind,object_key,mount_key,logical_path,delivery_path,visibility,asset_type,asset_state,created_at,updated_at FROM storage_entries WHERE storage_key='default' AND mount_key=? AND visibility='public' AND entry_kind='file' AND asset_state='ready' AND physical_delete_status='active' AND deleted_at IS NULL ORDER BY id"
const inventory = `
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
const db=new DatabaseSync(process.argv[1],{readOnly:true,allowExtension:false})
db.exec('PRAGMA trusted_schema=OFF; BEGIN')
const sites=db.prepare('SELECT id FROM cms_sites LIMIT 2').all()
if(!sites.length){db.close();process.stdout.write('null');process.exit(0)}
if(sites.length!==1)throw Error('scope')
const mount=sites[0].id==='site'?'asset':'asset-'+sites[0].id
const rows=db.prepare(${JSON.stringify(mediaQuery)}).all(mount)
const digest=createHash('sha256')
const site=sites[0].id
const tables=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row=>row.name))
function include(name,sql,...args){
 if(!tables.has(name))return
 digest.update(name)
 for(const row of db.prepare(sql).iterate(...args))digest.update(JSON.stringify(row))
}
let entryScope
if(tables.has('cms_modules')){
 entryScope=createHash('sha256').update(JSON.stringify(site)).digest('hex')
 include('cms_modules',"SELECT * FROM cms_modules WHERE site_id=? AND visibility='public' ORDER BY id",site)
 const pages="SELECT p.id FROM cms_pages p JOIN cms_modules m ON p.module_id=m.id WHERE p.site_id=? AND m.visibility='public'"
 include('cms_pages','SELECT * FROM cms_pages WHERE id IN ('+pages+') ORDER BY id',site)
 for(const name of ['cms_page_locales','cms_seo_pages'])include(name,'SELECT * FROM '+name+' WHERE page_id IN ('+pages+') ORDER BY page_id'+(name==='cms_page_locales'?',locale':''),site)
 include('cms_custom_data',"SELECT * FROM cms_custom_data WHERE site_id=? AND visibility='public' ORDER BY id",site)
 for(const m of db.prepare("SELECT id,key FROM cms_modules WHERE site_id=? AND visibility='public' AND type='model' ORDER BY id").all(site)){
   if(!/^[a-zA-Z0-9_.-]{1,128}$/.test(m.key))throw Error('model')
   const name='cms_entry_'+m.key
   include(name,'SELECT e.* FROM "'+name+'" e JOIN cms_site_entries s ON e.id=s.entry_id WHERE s.site_id=? AND e.module_id=? ORDER BY e.id',site,m.id)
 }
}
digest.update(JSON.stringify([site,rows]))
db.close()
process.stdout.write(JSON.stringify({entryScope,content:digest.digest('hex'),files:rows.map(row=>createHash('sha256').update(row.object_key).digest('hex'))}))
`
export async function mediaSnapshot(root, local, ctx, entriesOnly = false) {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--input-type=module', '-e', inventory, join(root, local)],
    { env: {}, timeout: 30000, signal: ctx.signal },
  )
  if (stdout === 'null') return null
  const result = {}
  const { content, files, entryScope } = JSON.parse(stdout)
  for (const hash of entriesOnly ? [] : files) {
    const path = 'apps/service/runtime/files/objects/' + hash
    if (!/^[a-f0-9]{64}$/.test(hash) || !(await regular(root, path))) throw Error('media')
    const [entry] = await ctx.resources.savedBytes([join(root, path)])
    if (!entry?.revision) throw Error('unsafe')
    result[hash] = entry.revision
  }
  return { content, media: result, entryScope }
}
