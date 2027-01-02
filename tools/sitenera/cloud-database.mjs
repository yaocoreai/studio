import { synchronizeEntries } from './cloud-entries.mjs'
import { synchronizeSchema } from './cloud-schema.mjs'
import { mediaQuery } from './cloud-media.mjs'
// Run in a child against the generated, account-specific Wrangler profile.
export const databaseTask = `
import {openCloudflareProxy} from './apps/sitenera/scripts/maintenance/cloudflare.ts'
import {openDatabase} from './apps/service/src/infrastructure/database/workers.ts'
import {migrateDatabase,seedDatabase} from './apps/service/scripts/db/run.ts'
const root=process.cwd()
const proxy=await openCloudflareProxy(root,'direct')
try {
 const db=proxy.env.DB
 if(process.env.STUDIO_LOCAL_DATABASE){
   await importContent(db)
 }else{
   const opened=await openDatabase({DB:db})
   try{
     await migrateDatabase(opened.database,root)
     await seedDatabase(opened.database,root)
   }finally{
     await opened.database.close?.()
     await opened.databases.close()
   }
 }
}finally{await proxy.dispose()}

${synchronizeSchema}
${synchronizeEntries}
async function importContent(db){
 const {DatabaseSync}=await import('node:sqlite')
 const action=process.env.STUDIO_ENTRY_ACTION
 const shared=!!process.env.STUDIO_SHARED_ENTRIES||!!action
 const choice=action?JSON.parse((await import('node:fs')).readFileSync(0,'utf8')):null
 const local=new DatabaseSync(process.env.STUDIO_LOCAL_DATABASE,{readOnly:action==='compare',allowExtension:false})
 try{
 local.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=3000; '+(action==='compare'?'BEGIN':'BEGIN IMMEDIATE'))
 const sites=local.prepare('SELECT id FROM cms_sites LIMIT 2').all()
 if(sites.length!==1)throw Error('scope')
 const source=sites[0].id,target=process.env.STUDIO_TARGET_SITE
 const check=await db.prepare('SELECT site_id FROM cms_domains WHERE host=?').bind(process.env.STUDIO_HOST).first()
 if(!target||check?.site_id!==target)throw Error('scope')
 async function invalidate(){
   if(proxy.env.SERVICE_CACHE){
     const {moduleCatalogKey}=await import('./apps/service/src/features/cms/module/service.ts')
     for(const key of [moduleCatalogKey(target),'modules:open'])await proxy.env.SERVICE_CACHE.delete(key)
   }
 }
 const batch=[],confirm=[]
 const receipt=process.env.STUDIO_IMPORT_ID
 const {createHash}=await import('node:crypto')
 const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
 const base=new Map()
 let replay=false
 if(receipt){
   if(!/^[a-f0-9]{64}$/.test(receipt))throw Error('receipt')
   await db.prepare('CREATE TABLE IF NOT EXISTS studio_cms_imports (site_id TEXT NOT NULL,receipt TEXT NOT NULL,PRIMARY KEY(site_id,receipt))').run()
   const done=await db.prepare('SELECT 1 FROM studio_cms_imports WHERE site_id=? AND receipt=?').bind(target,receipt).first()
   replay=!!done
   await db.prepare('CREATE TABLE IF NOT EXISTS studio_cms_rows (site_id TEXT NOT NULL,record TEXT NOT NULL,checksum TEXT NOT NULL,PRIMARY KEY(site_id,record))').run()
   for(const item of (await db.prepare('SELECT record,checksum FROM studio_cms_rows WHERE site_id=?').bind(target).all()).results)base.set(item.record,item.checksum)
   if(!replay)batch.push(db.prepare('INSERT INTO studio_cms_imports (site_id,receipt) VALUES (?,?)').bind(target,receipt))
 }
 function alreadyImported(kind,id,checksum){
   if(!receipt)return false
   const key=fingerprint([kind,id])
   if(base.has(key)){
     if(base.get(key)!==checksum)throw Error('conflict')
     return true
   }
   batch.push(db.prepare('INSERT INTO studio_cms_rows(site_id,record,checksum) VALUES (?,?,?)').bind(target,key,checksum))
   return false
 }
 const structure=choice&&['@entry','@module','@model'].includes(choice.entry)
 const {mapped,fresh}=await synchronize(local,db,source,target,batch,confirm,fingerprint,choice,action,shared,replay)
 if(choice?.history){
   if(action==='resolve'){
     if(batch.length)await db.batch(batch)
     local.exec('COMMIT')
     if(choice.side==='online')await invalidate()
   }
   return
 }
 async function insert(table,row,keys){
   const columns=Object.keys(row)
   if(!columns.every(k=>/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(k)&&(!Number.isInteger(row[k])||Number.isSafeInteger(row[k]))))throw Error('column')
   const names=columns.map(k=>'"'+k+'"').join(',')
   const old=fresh.has(table)?null:await db.prepare('SELECT * FROM '+table+' WHERE '+keys.map(k=>k+'=?').join(' AND ')).bind(...keys.map(k=>row[k])).first()
   const tracked=receipt&&['cms_pages','cms_page_locales','cms_seo_pages','cms_custom_data'].includes(table)
   const record=tracked&&fingerprint([table,...keys.map(k=>row[k])])
   const before=base.get(record)
   if(old){
     if(!columns.some(k=>old[k]!==row[k]))return true
     if(!tracked||('site_id' in row&&old.site_id!==target))throw Error('conflict')
     // Update only rows this installation inserted and which still match the last import.
     if(!before||before!==fingerprint(columns.map(k=>old[k])))return false
     const values=Object.values(row)
     const set=columns.filter(k=>!keys.includes(k))
     const sql='UPDATE '+table+' SET '+set.map(k=>'"'+k+'"=?').join(',')+' WHERE '+columns.map(k=>'"'+k+'" IS ?').join(' AND ')
     const guard=()=>db.prepare("SELECT CASE WHEN changes()=1 THEN 1 ELSE json_extract('stale','$') END")
     batch.push(db.prepare(sql).bind(...set.map(k=>row[k]),...columns.map(k=>old[k])),guard())
     batch.push(db.prepare('UPDATE studio_cms_rows SET checksum=? WHERE site_id=? AND record=? AND checksum=?').bind(fingerprint(values),target,record,before),guard())
     return true
   }
   if(before)return false
   if(tracked)batch.push(db.prepare('INSERT INTO studio_cms_rows(site_id,record,checksum) VALUES (?,?,?)').bind(target,record,fingerprint(Object.values(row))))
   batch.push(db.prepare('INSERT INTO '+table+' ('+names+') VALUES ('+columns.map(()=>'?').join(',')+')').bind(...Object.values(row)))
 }
 const retainedPages=new Set()
 if(!shared&&!replay){
 const pages=local.prepare("SELECT p.id,p.route_prefix,p.route_key,p.route_path,p.detail_enabled,p.template_key,p.content_json,p.status,p.remark,p.created_at,p.updated_at,m.key as storage_key FROM cms_pages p JOIN cms_modules m ON m.id=p.module_id WHERE p.site_id=? AND m.site_id=? AND m.visibility='public'").all(source,source)
 for(const {storage_key,...row} of pages){
   const mod=mapped.get(storage_key)
   if(!mod){retainedPages.add(row.id);continue}
   const online=await db.prepare('SELECT id FROM cms_pages WHERE site_id=? AND route_path=?').bind(target,row.route_path).first()
   if(online&&online.id!==row.id){
     retainedPages.add(row.id)
     continue
   }
   if(await insert('cms_pages',{...row,module_id:mod.id,site_id:target},['id'])===false){
     retainedPages.add(row.id)
     continue
   }
   for(const locale of local.prepare('SELECT page_id,locale,content_json,revision,published FROM cms_page_locales WHERE page_id=?').all(row.id))
     await insert('cms_page_locales',locale,['page_id','locale'])
   for(const seo of local.prepare('SELECT page_id,include_in_sitemap,noindex,content_json FROM cms_seo_pages WHERE page_id=?').all(row.id))
     await insert('cms_seo_pages',seo,['page_id'])
 }
 for(const row of local.prepare("SELECT id,key,name,schema_json,value_json,visibility,status,sort_order,revision,created_at,updated_at FROM cms_custom_data WHERE site_id=? AND visibility='public'").all(source)){
   if(receipt&&await db.prepare('SELECT 1 FROM cms_custom_data WHERE site_id=? AND key=? AND id<>?').bind(target,row.key,row.id).first())continue
   await insert('cms_custom_data',{...row,site_id:target},['id'])
 }
 }

 const models=local.prepare("SELECT id,key,logical_key,fixed_schema_json FROM cms_modules WHERE site_id=? AND type='model' AND visibility='public'").all(source)
 const modelTable=key=>{
   if(!/^[a-zA-Z0-9_.-]{1,128}$/.test(key))throw Error('model')
   return 'cms_entry_'+key
 }
 const mergeEntry=await entrySync(local,db,batch,source,target,fingerprint,choice,action,confirm)
 let matched=!!structure
 const owned=new Set()
 for(const model of models){
   if(structure||!mapped.has(model.key))continue
   if(action&&(model.logical_key??model.key)!==choice.model)continue
   const name=modelTable(model.key)
   if(!local.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name))continue
   const rows=local.prepare('SELECT e.* FROM "'+name+'" e JOIN cms_site_entries s ON s.entry_id=e.id WHERE s.site_id=? AND e.module_id=?').all(source,model.id)
   const mod=mapped.get(model.key)
   if(fresh.has(mod.table)&&mod.exists===false){
     if(await db.prepare('SELECT 1 FROM studio_cms_entry_sync WHERE site_id=? AND source_hash=? AND module_id=?').bind(target,fingerprint(source),mod.id).first())throw Error('schema')
     if(action)continue
   }
   const left=new Map(rows.map(r=>[r.id,r]))
   const right=new Map()
   if(!fresh.has(mod.table)){
     let cursor=''
     do{
       const entries=(await db.prepare('SELECT e.* FROM '+mod.table+' e JOIN cms_site_entries s ON s.entry_id=e.id WHERE s.site_id=? AND e.module_id=? AND e.id>? ORDER BY e.id LIMIT 100').bind(target,mod.id,cursor).all()).results
       for(const r of entries)right.set(r.id,r)
       cursor=entries.length===100?entries.at(-1).id:''
     }while(cursor)
   }
   const records=(await db.prepare('SELECT entry_id FROM studio_cms_entry_sync WHERE site_id=? AND source_hash=? AND module_id=?').bind(target,fingerprint(source),mod.id).all()).results
   for(const id of new Set([...left.keys(),...right.keys(),...records.map(r=>r.entry_id)])){
     if(action&&id!==choice.entry)continue
     const row=left.get(id),online=right.get(id)
     if(row&&retainedPages.has(row.page_id))continue

     if(owned.has(id))throw Error('duplicate')
     owned.add(id)
     if(!online&&await db.prepare('SELECT 1 FROM cms_site_entries WHERE entry_id=?').bind(id).first())throw Error('owner')
     if(action&&matched)throw Error('owner')
     matched=true
     await mergeEntry(mod,row,online,id,model,'"'+name+'"',replay)
   }
 }
 if(action&&!matched)throw Error('stale')
 if(!shared&&!replay){
 const mount=id=>id==='site'?'asset':'asset-'+id
 const entries=local.prepare(${JSON.stringify(mediaQuery)}).all(mount(source))
 if(entries.length){
   const {createHash}=await import('node:crypto')
   const {readFile}=await import('node:fs/promises')
   const {join}=await import('node:path')
   const approved=JSON.parse(await readFile(process.env.STUDIO_MEDIA,'utf8'))
   const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
   const bucket=proxy.env.STORAGE
   const pending=[]
   for(const entry of entries){
     const key=entry.object_key,file=hash(key)
     if(!approved[file]||!/^default[/](uploads[/])?[a-f0-9-]{36}$/.test(key))throw Error('media')
     const object=local.prepare("SELECT id,storage_key,object_key,content_type,size,checksum_sha256,etag,created_at,updated_at FROM storage_objects WHERE storage_key='default' AND object_key=? AND deleted_at IS NULL").get(key)
     if(!object)throw Error('object')
     if(alreadyImported('media',entry.id,fingerprint([key,approved[file]])))continue
     const read=async()=>{
       const data=await readFile(join(process.env.STUDIO_OBJECTS,file))
       if(hash(data)!==approved[file]||data.length<4)throw Error('changed')
       const end=data.length-4-data.readUInt32BE(data.length-4)
       if(end!==object.size||end<0)throw Error('size')
       const meta=JSON.parse(data.toString('utf8',end,data.length-4)),body=data.subarray(0,end)
       if(meta.key!==key||meta.etag!==hash(body)||object.etag!==meta.etag)throw Error('checksum')
       return body
     }
     await read()
     const verify=async()=>{
       const value=await bucket.get(key)
       if(!value)return false
       if(!value.etag||value.size!==object.size||hash(Buffer.from(await value.arrayBuffer()))!==object.etag)throw Error('collision')
       return value.etag
     }
     const current=await verify()
     const existing=await db.prepare('SELECT id,deleted_at FROM storage_objects WHERE id=? OR (storage_key=? AND object_key=?)').bind(object.id,'default',key).first()
     if(existing&&(!current||existing.id!==object.id||existing.deleted_at!==null))throw Error('conflict')
     const save=async etag=>{
       if(!etag)throw Error('upload')
       await insert('storage_objects',{...object,etag,deleted_at:null},['id'])
       await insert('storage_entries',{...entry,mount_key:mount(target),physical_delete_status:'active',deleted_at:null},['id'])
     }
     if(current)await save(current)
     else pending.push(async()=>{
       await bucket.put(key,await read(),{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:object.content_type}})
       await save(await verify())
     })
   }
   for(const upload of pending)await upload()
 }
 }
 if(action==='compare')return
 if(batch.length)await db.batch(batch)
 local.exec('COMMIT')
 // A crash between commits leaves a recoverable pair of hashes on D1.
 if(confirm.length)await db.batch(confirm)
 await invalidate()
 }finally{local.close()}
}
`
