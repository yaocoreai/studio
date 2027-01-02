// Injected into entrySync in the reviewed WebUnit child. Keep only hashes in D1.
// The pending flag distinguishes a lost SQLite commit from a subsequent deletion.
export const lifecycle = String.raw`
 const snapshot=row=>fingerprint(Object.keys(row).filter(k=>row[k]!=null).sort().map(k=>[k,row[k]]))
 const meta=['id','module_id','parent_entry_id','page_id','remark','create_fingerprint','sort_order','status','revision','created_at','updated_at','translation_generation','translation_applied','translation_attempted_at']
 const missing='@delete'
 function saveLife(map,left,right){
   // A field-only operation must not mark unrelated edits as safe to delete.
   const keys=new Set(['remark','status','sort_order','parent_entry_id','page_id',...Object.keys(left).filter(k=>k.startsWith('field_'))])
   const divergent=[...keys].some(k=>(left[k]??null)!==(right[k]??null))
   map.set('@life',{local:snapshot(left),online:snapshot(right),divergent})
 }
 async function presence(mod,model,table,row,online,id,state,params,replay){
   const base=new Map(state?JSON.parse(state.fields_json):[])
   const life=base.get('@life')
   const previous=state?JSON.parse(state.conflicts_json):[]
   const remove=()=>db.prepare('DELETE FROM studio_cms_entry_sync WHERE site_id=? AND source_hash=? AND entry_id=? AND module_id=? AND fields_json=? AND conflicts_json=?').bind(...params,mod.id,state.fields_json,state.conflicts_json)
   const save=(map,issues,pending)=>{
     const final=JSON.stringify([...map])
     if(pending)map.set('@pending',pending)
     const raw=JSON.stringify([...map]),list=JSON.stringify(issues)
     if(!state){
       batch.push(db.prepare('INSERT INTO studio_cms_entry_sync(site_id,source_hash,entry_id,module_id,fields_json,conflicts_json) VALUES (?,?,?,?,?,?)').bind(...params,mod.id,raw,list))
     }else if(state.fields_json!==raw||state.conflicts_json!==list){
       batch.push(db.prepare('UPDATE studio_cms_entry_sync SET fields_json=?,conflicts_json=? WHERE site_id=? AND source_hash=? AND entry_id=? AND module_id=? AND fields_json=? AND conflicts_json=?').bind(raw,list,...params,mod.id,state.fields_json,state.conflicts_json))
       guard()
     }
     if(pending==='download')confirm.push(db.prepare('UPDATE studio_cms_entry_sync SET fields_json=? WHERE site_id=? AND source_hash=? AND entry_id=? AND fields_json=? AND conflicts_json=?').bind(final,...params,raw,list))
     if(pending==='delete')confirm.push(db.prepare('DELETE FROM studio_cms_entry_sync WHERE site_id=? AND source_hash=? AND entry_id=? AND fields_json=? AND conflicts_json=?').bind(...params,raw,list))
   }
   const pending=base.get('@pending')
   if(replay&&!pending)return
   if(!row&&(local.prepare('SELECT 1 FROM cms_site_entries WHERE entry_id=?').get(id)||local.prepare('SELECT 1 FROM '+table+' WHERE id=?').get(id)))throw Error('owner')
   if(!online&&mod.exists&&await db.prepare('SELECT 1 FROM '+mod.table+' WHERE id=?').bind(id).first())throw Error('owner')
   if(!row&&!online){
     if(action||!state)throw Error('stale')
     batch.push(db.prepare("SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM cms_site_entries WHERE entry_id=?) THEN 1 ELSE json_extract('stale','$') END").bind(id))
     batch.push(remove());guard();return
   }
   const survivor=row??online
   const fields=mod.properties.filter(f=>f.definition.visibility!=='private')
   const publicColumns=new Set(fields.map(f=>f.column))
   const changed=!life||life.divergent||life[row?'local':'online']!==snapshot(survivor)
   const extra=Object.keys(survivor).some(k=>k.startsWith('field_')&&!publicColumns.has(k)&&survivor[k]!=null)
   let deleting=!!state&&!mod.restore?.has('@model')&&!(pending==='download'&&!row)
   if(action){
     if(choice.field!==missing||!previous.includes(missing))throw Error('stale')
     const version=fingerprint([params,mod.id,mod.schemaJson,state.fields_json,!!row,snapshot(survivor)])
     if(action==='compare'){
       const visible=Object.fromEntries(fields.filter(f=>survivor[f.column]!=null).map(f=>[f.key,decodeEntityValue(f,survivor[f.column])]))
       const value={status:survivor.status,remark:survivor.remark,sortOrder:survivor.sort_order,parentId:survivor.parent_entry_id,pageId:survivor.page_id,fields:visible}
       process.stdout.write(JSON.stringify({version,local:row?value:null,online:online?value:null}))
       return
     }
     if(choice.version!==version||!['local','online'].includes(choice.mode))throw Error('stale')
     deleting=choice.mode==='local'?!row:!online
   }else if(deleting&&(changed||extra||previous.length||survivor.page_id||[...base.values()].some(v=>v?.from))){
     save(base,[missing]);return
   }
   // No page cascade. A connected page must be handled through the CMS.
   const isLocal=deleting?!!row:!row
   const site=isLocal?source:target,moduleId=isLocal?model.id:mod.id
   const dest=isLocal?table:mod.table
   const conn=isLocal?sqlite:connection
   const write=stmt=>isLocal?stmt.run():batch.push(stmt)
   const execute=(sql,...args)=>write(conn.prepare(sql).bind(...args))
   const requireRow=(sql,...args)=>{
     if(isLocal){if(execute(sql,...args).changes!==1)throw Error('stale')}
     else{execute(sql,...args);guard()}
   }
   if(online){
     const keys=Object.keys(online)
     if(keys.some(k=>!meta.includes(k)&&!/^field_[a-z0-9_-]+$/.test(k)))throw Error('schema')
     const match=keys.map(k=>'"'+k+'" IS ?').join(' AND ')
     batch.push(db.prepare('SELECT CASE WHEN EXISTS(SELECT 1 FROM '+mod.table+' WHERE '+match+") THEN 1 ELSE json_extract('stale','$') END").bind(...keys.map(k=>online[k])))
     batch.push(db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM cms_site_entries s JOIN cms_modules m ON m.site_id=s.site_id WHERE s.entry_id=? AND s.site_id=? AND m.id=? AND m.visibility='public' AND m.fixed_schema_json=?) THEN 1 ELSE json_extract('stale','$') END").bind(id,target,mod.id,mod.schemaJson))
   }else if(deleting){
     batch.push(db.prepare("SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM cms_site_entries WHERE entry_id=?) THEN 1 ELSE json_extract('stale','$') END").bind(id))
   }
   if(deleting){
     if(survivor.page_id||extra)throw Error('dependency')
     const refs="SELECT 1 FROM cms_index_references WHERE resource_type='module' AND resource_id=?"
     const tables="SELECT name FROM sqlite_master WHERE type='table' AND name GLOB 'cms_entry_*'"
     const list=isLocal?local.prepare(tables).all():(await db.prepare(tables).all()).results
     const checks=[refs]
     for(const {name} of list){
       if(!/^cms_entry_[A-Za-z0-9_.-]+$/.test(name))throw Error('schema')
       const info='PRAGMA table_info("'+name+'")'
       const cols=isLocal?local.prepare(info).all():(await db.prepare(info).all()).results
       if(cols.some(c=>c.name==='parent_entry_id'))checks.push('SELECT 1 FROM "'+name+'" WHERE parent_entry_id=?')
     }
     for(const sql of checks){
       const blocked=isLocal?local.prepare(sql).get(id):await db.prepare(sql).bind(id).first()
       if(blocked){
         if(action)throw Error('dependency')
         save(base,[missing]);return
       }
       execute("SELECT CASE WHEN NOT EXISTS("+sql+") THEN 1 ELSE json_extract('dependency','$') END",id)
     }
     requireRow('DELETE FROM '+dest+' WHERE id=? AND module_id=?',id,moduleId)
     requireRow('DELETE FROM cms_site_entries WHERE site_id=? AND entry_id=?',site,id)
     execute('DELETE FROM cms_index_search WHERE owner_id=?',id)
     execute("DELETE FROM cms_index_references WHERE owner_type='siteModuleEntry' AND owner_id=?",id)
     execute('DELETE FROM cms_category_list_orders WHERE entry_id=? OR category_entry_id=?',id,id)
     if(isLocal){
       base.set('@life',{local:snapshot(row)})
       save(base,[],'delete')
     }else{batch.push(remove());guard()}
   }else{
     const columns=isLocal?local.prepare('PRAGMA table_info('+table+')').all():null
     const allowed=new Set(columns?.map(c=>c.name))
     const copy=Object.fromEntries(Object.entries(survivor).filter(([k])=>(meta.includes(k)||publicColumns.has(k))&&(!isLocal||allowed.has(k))))
     copy.module_id=moduleId
     if(Object.values(copy).some(v=>typeof v==='number'&&(!Number.isFinite(v)||(Number.isInteger(v)&&!Number.isSafeInteger(v)))))throw Error('column')
     if(copy.page_id&&isLocal&&!local.prepare("SELECT 1 FROM cms_pages WHERE id=? AND site_id=?").get(copy.page_id,site))copy.page_id=null
     if(copy.page_id&&!isLocal&&process.env.STUDIO_SHARED_ENTRIES&&!await db.prepare('SELECT 1 FROM cms_pages WHERE id=? AND site_id=?').bind(copy.page_id,site).first())throw Error('page')
     const keys=Object.keys(copy)
     execute('INSERT INTO cms_site_entries(entry_id,site_id) VALUES(?,?)',id,site)
     execute('INSERT INTO '+dest+' ('+keys.map(k=>'"'+k+'"').join(',')+') VALUES ('+keys.map(()=>'?').join(',')+')',...Object.values(copy))
     const next=new Map()
     for(const f of fields){
       if(!Object.hasOwn(copy,f.column))continue
       next.set(f.key,fingerprint(copy[f.column]))
       await indexes(id,f.key,isLocal)
     }
     const inserted=isLocal?local.prepare('SELECT * FROM '+dest+' WHERE id=?').get(id):copy
     saveLife(next,row??inserted,online??inserted)
     save(next,[],isLocal?'download':undefined)
   }
   requireRow("UPDATE cms_modules SET entry_epoch=entry_epoch+1 WHERE id=? AND site_id=? AND visibility='public' AND fixed_schema_json=?",moduleId,site,isLocal?model.fixed_schema_json:mod.schemaJson)
   if('revision' in survivor){
     const scope={pageId:survivor.page_id??null,parentId:survivor.parent_entry_id??null,status:survivor.status??'active'}
     write(publicationIntent(conn,{siteId:site,kind:deleting?'delete':'create',moduleId,resourceId:id,sourceRevision:survivor.revision,...(deleting?{before:scope}:{after:scope})}))
     for(const stmt of markEntryLists(conn,moduleId,[null,scope.parentId],[id]))write(stmt)
   }
 }
`
