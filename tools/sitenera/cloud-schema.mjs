import { modelSync } from './cloud-models.mjs'
// Executed with the reviewed WebUnit source in the database child. Never replay local DDL.
export const synchronizeSchema = `
async function synchronize(local,db,source,target,batch,confirm,fingerprint,choice,action,shared,replay){
 const {isDeepStrictEqual:equal}=await import('node:util')
 await import('./apps/service/src/app/cms-bootstrap.ts')
 const {ensureCmsTypes,cmsFieldType}=await import('./apps/service/src/features/cms/type-registry.ts')
 const {compileModelFields}=await import('./apps/service/src/features/cms/entry/model-fields.ts')
 const {compileEntityLayout,entitySchema}=await import('./apps/service/src/features/cms/entry/entity-layout.ts')
 await ensureCmsTypes()
 function check(ok){if(!ok)throw Error('schema')}
 function parse(json){
   const value=JSON.parse(json)
   check(value&&typeof value==='object'&&!Array.isArray(value))
   return value
 }
 function fields(previous=[],incoming=[],nested=false){
   check(Array.isArray(previous)&&Array.isArray(incoming))
   const merged=new Map(previous.map(field=>[field.key,field]))
   const seen=new Set()
   for(const next of incoming){
     check(next.key&&!seen.has(next.key))
     seen.add(next.key)
     const old=merged.get(next.key)
     if(!old){check(!nested||!next.required);merged.set(next.key,next);continue}
     merged.set(next.key,merge(old,next))
   }
   return [...merged.values()]
 }
 function merge(old,next){
   for(const prop of ['type','reference','locale','columns','columnForm'])check(equal(old[prop],next[prop]))
   check(!!old.items===!!next.items)
   const result={...old}
   if(next.fields)result.fields=fields(old.fields,next.fields,true)
   if(next.items)result.items=merge(old.items,next.items)
   if(next.options){
     const options=new Map((old.options??[]).map(o=>[o.value,o]))
     for(const option of next.options)if(!options.has(option.value))options.set(option.value,option)
     result.options=[...options.values()]
   }
   return result
 }
 const rows=local.prepare("SELECT * FROM cms_modules WHERE site_id=? AND visibility='public' ORDER BY sort_order,id").all(source)
 const byKey=new Map(rows.map(r=>[r.key,r]))
 const mapped=new Map(),fresh=new Set(),visiting=new Set()
 async function sync(row){
   check(row&&!visiting.has(row.key))
   if(mapped.has(row.key))return mapped.get(row.key)
   visiting.add(row.key)
   const parent=row.parent_key?await sync(byKey.get(row.parent_key)):null
   const logical=row.logical_key??row.key
   check(/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(logical))
   const old=await db.prepare("SELECT * FROM cms_modules WHERE site_id=? AND coalesce(logical_key,key)=?").bind(target,logical).first()
   const id=old?.id??crypto.randomUUID()
   const key=old?.key??'m'+id.replaceAll('-','')
   check(/^[a-zA-Z0-9_.-]{1,128}$/.test(key))
   const parentKey=parent?.key??null
   if(old)check(old.visibility==='public'&&old.type===row.type&&old.parent_key===parentKey)
   const input=parse(row.fixed_schema_json)
   const before=old?parse(old.fixed_schema_json):null
   const schema=before?{...before}:{...input,key}
   if(before)check(before.customType===input.customType)
   for(const field of ['entryProperties','moduleProperties']){
     if(input[field])schema[field]=fields(before?.[field],input[field])
   }
   compileModelFields(key,schema.moduleProperties??[])
   const entry=compileModelFields(key,schema.entryProperties??[])
   const layout=compileEntityLayout({key,entry})
   const table='"'+layout.table+'"'
   const columns=(await db.prepare('PRAGMA table_info('+table+')').all()).results
   const names=new Map(columns.map(c=>[c.name,c]))
   let changed=false
   if(!columns.length){
     for(const command of entitySchema(layout,schema.view==='tree'?schema.listCreatedAt??'asc':undefined))batch.push(db.prepare(command.sql))
     fresh.add(table)
     changed=true
   }else{
     check(old)
     for(const field of entry.fields){
       const type=cmsFieldType(field.type).column.sqlType
       check(['INTEGER','BIGINT','REAL','TEXT'].includes(type))
       const col=names.get(field.column)
       if(col){
         const actual=col.type.toUpperCase()
         check(!col.notnull&&(actual===type||(['INTEGER','BIGINT','INT'].includes(actual)&&['INTEGER','BIGINT'].includes(type))))
       }else{
         check(/^field_[a-z0-9_-]+$/.test(field.column))
         batch.push(db.prepare('ALTER TABLE '+table+' ADD COLUMN "'+field.column+'" '+type+' NULL'))
         changed=true
       }
     }
   }
   const now=new Date().toISOString()
   if(old){
     if(changed||!equal(before,schema)){
       batch.push(db.prepare('UPDATE cms_modules SET fixed_schema_json=?,updated_at=?,revision=revision+1,entry_epoch=entry_epoch+1 WHERE site_id=? AND id=? AND revision=? AND fixed_schema_json=?').bind(JSON.stringify(schema),now,target,id,old.revision,old.fixed_schema_json))
       batch.push(db.prepare("SELECT CASE WHEN changes()=1 THEN 1 ELSE json_extract('stale','$') END"))
     }
   }else{
     batch.push(db.prepare("INSERT INTO cms_modules (id,site_id,key,logical_key,parent_key,name,group_key,type,visibility,route_prefix,default_template_key,fixed_schema_json,properties_json,sort_order,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(id,target,key,logical,parentKey,row.name,parent?.group??logical,row.type,'public',row.route_prefix,row.default_template_key,JSON.stringify(schema),row.properties_json,row.sort_order,row.status,now,now))
   }
   const shared=!!process.env.STUDIO_SHARED_ENTRIES
   const item={id,key,exists:!!columns.length,properties:entry.fields.filter(f=>(!shared||before?.entryProperties?.some(p=>p.key===f.key)&&names.has(f.column))&&input.entryProperties?.some(p=>p.key===f.key&&p.visibility!=='private')),schemaJson:old&&(shared||!changed&&equal(before,schema))?old.fixed_schema_json:JSON.stringify(schema),group:old?.group_key??parent?.group??logical,table,fields:new Set(entry.fields.map(f=>f.column))}
   mapped.set(row.key,item)
   visiting.delete(row.key)
   return item
 }
 if(!shared&&!replay)for(const row of rows)if(row.type!=='model')await sync(row)
 ${modelSync}
 return {mapped,fresh}
}
`
