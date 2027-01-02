import { lifecycle } from './cloud-lifecycle.mjs'
// Runs inside the reviewed database child. Only equal or successfully copied values
// advance the common ancestor. Pending pulls survive an interrupted SQLite commit.
export const synchronizeEntries = String.raw`
async function entrySync(local,db,batch,source,target,fingerprint,choice,action,confirm){
 const {publicationIntent}=await import('./apps/service/src/features/cms/publication/intent.ts')
 const {markEntryLists}=await import('./apps/service/src/features/cms/entry/list-cache.ts')
 const connection={dialect:'sqlite',prepare:sql=>db.prepare(sql)}
 const scope=fingerprint(source)
 if(!action)await db.prepare("CREATE TABLE IF NOT EXISTS studio_cms_entry_sync (site_id TEXT NOT NULL,source_hash TEXT NOT NULL,entry_id TEXT NOT NULL,module_id TEXT NOT NULL,fields_json TEXT NOT NULL,conflicts_json TEXT NOT NULL,PRIMARY KEY(site_id,source_hash,entry_id))").run()
 const guard=()=>batch.push(db.prepare("SELECT CASE WHEN changes()=1 THEN 1 ELSE json_extract('stale','$') END"))
 const siteKey=id=>id==='site'?'cms.site':'cms.sites.'+id+'.site'
 const localeSql="SELECT value_raw FROM config_records WHERE key=? AND deleted_at IS NULL"
 const locale=record=>record?JSON.parse(record.value_raw).defaultLocale?.toLowerCase():undefined
 const localLocale=locale(local.prepare(localeSql).get(siteKey(source)))
 const onlineLocale=locale(await db.prepare(localeSql).bind(siteKey(target)).first())
 if(localLocale!==onlineLocale)throw Error('locale')
 const {decodeEntityValue,encodeEntityValue}=await import('./apps/service/src/features/cms/entry/entity-codec.ts')
 const {encodeFixedInput}=await import('./apps/service/src/features/cms/entry/fixed-input.ts')
 const {projectFixedSearchFields}=await import('./apps/service/src/features/cms/entry/fixed-search.ts')
 const {validateFixedInputReferences}=await import('./apps/service/src/features/cms/entry/fixed-references.ts')
 const {prepareFixedReferenceWrites}=await import('./apps/service/src/features/cms/entry/fixed-reference-index.ts')
 const sqlite={dialect:'sqlite',prepare(sql){
   return {bind(...args){
     const stmt=local.prepare(sql)
     return {run:()=>stmt.run(...args),first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)})}
   }}
 }}
 async function indexes(id,key,pull){
   for(const [table,columns,condition] of [
     ['cms_index_search','owner_id,locale,field_key,position,search_text',''],
     ['cms_index_references','owner_type,owner_id,field_key,locale,path,resource_type,resource_id,reference_key'," AND owner_type='siteModuleEntry'"]
   ]){
     const where=' WHERE owner_id=? AND field_key=?'+condition+(localLocale?' AND locale=?':'')
     const args=localLocale?[id,key,localLocale]:[id,key]
     const read='SELECT '+columns+' FROM '+table+where
     const write=statement=>pull?statement.run():batch.push(statement)
     const dest=pull?sqlite:db
     write(dest.prepare('DELETE FROM '+table+where).bind(...args))
     for(const index of pull?(await db.prepare(read).bind(...args).all()).results:local.prepare(read).all(...args)){
       const values=columns.split(",").map(k=>index[k])
       write(dest.prepare('INSERT INTO '+table+' ('+columns+') VALUES ('+values.map(()=>'?').join(',')+')').bind(...values))
     }
   }
 }
 async function manual(id,field,value){
   const schema={fields:[field]},key=field.key,values={[key]:value}
   const encoded=encodeFixedInput(schema,values,{encode:encodeEntityValue})
   const refs=await validateFixedInputReferences(connection,target,schema,values)
   await validateFixedInputReferences(sqlite,source,schema,values)
   const lang=localLocale??'en'
   local.prepare('DELETE FROM cms_index_search WHERE owner_id=? AND field_key=? AND locale=?').run(id,key,lang)
   for(const item of projectFixedSearchFields(schema,'siteModuleEntry',encoded,lang,{decode:decodeEntityValue}))
     local.prepare('INSERT INTO cms_index_search(owner_id,locale,field_key,position,search_text) VALUES(?,?,?,0,?)').run(id,lang,key,item.searchText)
   for(const stmt of prepareFixedReferenceWrites(sqlite,{ownerType:'siteModuleEntry',ownerId:id,fields:[key],locale:lang,sourceLocale:lang,references:refs}))stmt.run()
   return encoded[key]
 }
 ${lifecycle}
 return async function merge(mod,row,online,id,model,table,replay){
   const params=[target,scope,id]
   const state=await db.prepare('SELECT module_id,fields_json,conflicts_json FROM studio_cms_entry_sync WHERE site_id=? AND source_hash=? AND entry_id=?').bind(...params).first()
   if(state&&state.module_id!==mod.id)throw Error('owner')
   if(!row||!online)return presence(mod,model,table,row,online,id,state,params,replay)
   const ancestor=new Map(state?JSON.parse(state.fields_json):[])
   if(replay&&!ancestor.has('@pending')&&![...ancestor.values()].some(v=>v?.from))return false
   ancestor.delete('@pending')
   const previous=state?JSON.parse(state.conflicts_json):[]
   if(action&&(!previous.includes(choice.field)||!mod.properties.some(f=>f.key===choice.field&&f.definition.visibility!=='private'&&Object.hasOwn(row,f.column)&&Object.hasOwn(online,f.column))))throw Error('stale')
   const conflicts=action?previous.filter(k=>k!==choice.field):[],accepted=[],pulls=[],pending=new Map()
   for(const field of mod.properties){
     const {column,key}=field
     if(!Object.hasOwn(row,column)||field.definition.visibility==='private')continue
     if(action&&key!==choice.field)continue
     const value=row[column]
     if(typeof value==='number'&&(!Number.isFinite(value)||(Number.isInteger(value)&&!Number.isSafeInteger(value))))throw Error('column')
     // Restoring a missing definition must not turn an empty column into a deletion.
     const restored=mod.restore?.has(key)||mod.restore?.has('@model')
     let a=restored?undefined:ancestor.get(key)
     const l=fingerprint(value)

     const r=fingerprint(online[column]??null)
     if(a&&typeof a==='object')a=l===a.from?a.from:undefined
     if(mod.migrated?.has(key)&&!action){
       if(l===r)ancestor.set(key,l)
       else {ancestor.delete(key);conflicts.push(key)}
       continue
     }
     if(action){
       if(l===r||a===l||a===r)throw Error('stale')
       const version=fingerprint([target,scope,mod.id,id,key,field.definition,l,r,state.fields_json])
       if(action==='compare'){
         const decode=v=>v===null?null:decodeEntityValue(field,v)
         process.stdout.write(JSON.stringify({version,local:decode(value),online:decode(online[column])}))
         return false
       }
       if(choice.version!==version)throw Error('stale')
       if(choice.mode==='manual'){
         row[column]=await manual(id,field,choice.value)
         accepted.push(field)
         pulls.push(field)
       }else if(choice.mode==='local')accepted.push(field)
       else if(choice.mode==='online'){row[column]=online[column];pulls.push(field)}
       else throw Error('choice')
       ancestor.set(key,fingerprint(row[column]))
       if(choice.mode!=='local')pending.set(key,l)
     }
     else if(l===r)ancestor.set(key,l)
     else if(a===l||(!a&&value===null&&(restored||mod.pulled?.has(column)))){
       row[column]=online[column]??null
       pulls.push(field)
       pending.set(key,l)
       ancestor.set(key,r)
     }
     else if(a===r||(!a&&(!Object.hasOwn(online,column)||restored&&online[column]===null))){
       accepted.push(field)
       ancestor.set(key,l)
     }else conflicts.push(key)
   }
   if(pulls.length){
     const changes=pulls.map(f=>'"'+f.column+'"=?')
     const values=pulls.map(f=>row[f.column])
     if('revision' in row)changes.push('revision=revision+1')
     if('updated_at' in row){changes.push('updated_at=?');values.push(new Date().toISOString())}
     if(pulls.some(f=>f.locale)&&'translation_generation' in row)changes.push('translation_generation=translation_generation+1','translation_attempted_at=NULL')
     if(local.prepare('UPDATE '+table+' SET '+changes.join(',')+' WHERE id=? AND module_id=?').run(...values,id,model.id).changes!==1)throw Error('stale')
     if(local.prepare("UPDATE cms_modules SET entry_epoch=entry_epoch+1 WHERE site_id=? AND id=? AND visibility='public'").run(source,model.id).changes!==1)throw Error('stale')
     if('revision' in row){
       const pageId=row.page_id??null
       for(const stmt of [publicationIntent(sqlite,{siteId:source,kind:'fields',moduleId:model.id,resourceId:id,sourceRevision:row.revision+1,before:{pageId},after:{pageId,routeVerified:true}}),...markEntryLists(sqlite,model.id,[],[id])])stmt.run()
     }
     for(const f of pulls){
       if(choice?.mode!=='manual')await indexes(id,f.key,true)
       const sql='SELECT CASE WHEN EXISTS (SELECT 1 FROM '+mod.table+' e JOIN cms_site_entries s ON s.entry_id=e.id JOIN cms_modules m ON m.id=e.module_id AND m.site_id=s.site_id WHERE e.id=? AND e.module_id=? AND s.site_id=? AND m.visibility=\'public\' AND m.fixed_schema_json=? AND e."'+f.column+'" IS ?'+('revision' in online?' AND e.revision=?':'')+") THEN 1 ELSE json_extract('stale','$') END"
       batch.push(db.prepare(sql).bind(id,mod.id,target,mod.schemaJson,online[f.column]??null,...('revision' in online?[online.revision]:[])))
     }
   }
   if(accepted.length){
     const changes=accepted.map(f=>'"'+f.column+'"=?')
     const values=accepted.map(f=>row[f.column])
     if('revision' in online)changes.push('revision=revision+1')
     if('updated_at' in online){changes.push('updated_at=?');online.updated_at=new Date().toISOString();values.push(online.updated_at)}
     if(accepted.some(f=>f.locale)&&'translation_generation' in online)changes.push('translation_generation=translation_generation+1','translation_attempted_at=NULL')
     const where=['id=?','module_id=?','EXISTS (SELECT 1 FROM cms_site_entries WHERE site_id=? AND entry_id=?)']
     values.push(id,mod.id,target,id)
     if('revision' in online){where.push('revision=?');values.push(online.revision)}
     else for(const f of accepted){where.push('"'+f.column+'" IS ?');values.push(online[f.column]??null)}
     batch.push(db.prepare('UPDATE '+mod.table+' SET '+changes.join(',')+' WHERE '+where.join(' AND ')).bind(...values))
     guard()
     batch.push(db.prepare("UPDATE cms_modules SET entry_epoch=entry_epoch+1 WHERE site_id=? AND id=? AND visibility='public' AND fixed_schema_json=?").bind(target,mod.id,mod.schemaJson))
     guard()
     for(const field of accepted)await indexes(id,field.key,false)
     if('revision' in online){
       const pageId=online.page_id??null
       batch.push(publicationIntent(connection,{siteId:target,kind:'fields',moduleId:mod.id,resourceId:id,sourceRevision:online.revision+1,before:{pageId},after:{pageId,routeVerified:true}}),...markEntryLists(connection,mod.id,[],[id]))
     }
   }
   if(!conflicts.length){
     const after=pulls.length?local.prepare('SELECT * FROM '+table+' WHERE id=?').get(id):row
     for(const f of accepted)online[f.column]=row[f.column]
     if(accepted.length&&'revision' in online)online.revision++
     if(accepted.some(f=>f.locale)&&'translation_generation' in online){online.translation_generation++;online.translation_attempted_at=null}
     saveLife(ancestor,after,online)
   }
   const final=JSON.stringify([...ancestor]),issues=JSON.stringify(conflicts.sort())
   for(const [key,from] of pending)ancestor.set(key,{from,to:ancestor.get(key)})
   const fields=JSON.stringify([...ancestor])
   if(pending.size)confirm.push(db.prepare('UPDATE studio_cms_entry_sync SET fields_json=? WHERE site_id=? AND source_hash=? AND entry_id=? AND module_id=? AND fields_json=? AND conflicts_json=?').bind(final,...params,mod.id,fields,issues))
   if(!state){
     batch.push(db.prepare('INSERT INTO studio_cms_entry_sync(site_id,source_hash,entry_id,module_id,fields_json,conflicts_json) VALUES (?,?,?,?,?,?)').bind(...params,mod.id,fields,issues))
   }else if(fields!==state.fields_json||issues!==state.conflicts_json){
     batch.push(db.prepare('UPDATE studio_cms_entry_sync SET fields_json=?,conflicts_json=? WHERE site_id=? AND source_hash=? AND entry_id=? AND module_id=? AND fields_json=? AND conflicts_json=?').bind(fields,issues,...params,mod.id,state.fields_json,state.conflicts_json))
     guard()
   }
   return !online
 }
}
`
