import {filePath,fileUri,parseResource} from './uri.mjs'
const scheme='studio://resource'
function requirePath(ok){if(!ok)throw Error('INVALID_URI')}
export const encodeName=name=>encodeURIComponent(name).replaceAll('!','%21')
export function logicalPath(uri){
  requirePath(typeof uri==='string' && uri.startsWith(scheme+'/') && uri.length<=8192 && !/[?#\\\x00-\x1f]/.test(uri))
  const layers=uri.slice(scheme.length).split('!/')
  requirePath(layers.length<=9)
  return layers.map((layer,i)=>{
    const part=(i?'/':'')+layer
    requirePath(!part.includes('!') && (part!=='/' || layers.length===1 || i===layers.length-1))
    return filePath('studio://file'+part)
  })
}
export function resourceUri(parts){
  const uri=scheme+parts.map(path=>fileUri(path).slice(13).replaceAll('!','%21')).join('!')
  logicalPath(uri)
  return uri
}
export function resolveReference(base,href,root='/'){
  requirePath(typeof href==='string' && !!href && href.length<=8192 && !/[\\\x00-\x1f]/.test(href))
  if(/^https?:\/\//.test(href)){
    const url=new URL(href)
    requirePath(!url.username && !url.password)
    return {external:url.href}
  }
  const index=href.indexOf('#')
  const path=index<0?href:href.slice(0,index)
  const fragment=index<0?'':decodeURIComponent(href.slice(index+1))
  requirePath(!/[\x00-\x1f]/.test(fragment))
  if(path.startsWith('studio://')){
    const {protocol}=parseResource(path)
    if(protocol==='resource')logicalPath(path)
    if(protocol==='file')filePath(path)
    return {uri:path,fragment}
  }
  requirePath(!path.startsWith('//') && !/[?:]/.test(path))
  if(!path)return {uri:base,fragment}
  const local=base.startsWith('studio://file/')
  const chain=local?[filePath(base)]:logicalPath(base)
  const current=chain.pop()
  const abs=path.startsWith('/')
  const segments=abs?(chain.length?[]:root.split('/').filter(Boolean)):current.slice(1).split('/').slice(0,-1)
  for(const [i,layer] of path.split('!/').entries()){
    if(i){
      requirePath(segments.length)
      chain.push('/'+segments.join('/'))
      segments.length=0
    }
    for(const value of layer.split('/')){
      if(!value||value==='.')continue
      if(value==='..'){requirePath(segments.length);segments.pop();continue}
      const name=decodeURIComponent(value)
      requirePath(name!=='.' && name!=='..' && !/[\\/\x00-\x1f]/.test(name))
      segments.push(name)
    }
  }
  chain.push('/'+segments.join('/'))
  return {uri:local && chain.length===1?fileUri(chain[0]):resourceUri(chain),fragment}
}
