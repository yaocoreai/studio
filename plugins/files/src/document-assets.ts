import {readStream,resolveReference,toFileUri,fromFileUri} from '@studio/sdk/react'

const formats:Record<string,string>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',avif:'image/avif',svg:'image/svg+xml',woff2:'font/woff2',woff:'font/woff',css:'text/css'}
async function asset(base:string,href:string,root:string,signal:AbortSignal,style=false){
  const remote=base.startsWith('studio://resource/')
  const uri=remote?base:toFileUri(base.startsWith('/')?base:root.replace(/\/$/,'')+'/'+base)
  const target=resolveReference(uri,href,root).uri
  if(!target||!href||href.startsWith('studio:')||href.includes('!/'))throw Error('Invalid asset')
  const path=remote?target:fromFileUri(target)
  if(!remote && (!root||!path.startsWith(root.replace(/\/$/,'')+'/')))throw Error('External asset')
  const mime=formats[path.split('.').at(-1)!.toLowerCase()]
  if(!mime||style!==(mime==='text/css'))throw Error('Unsupported asset')
  const {stream,size}=await readStream(path,{signal})
  if(size>8*1024*1024){await stream.cancel();throw Error('Asset too large')}
  const bytes=await new Response(stream).arrayBuffer()
  if(style)return {value:new TextDecoder().decode(bytes),path}
  const value=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(reader.error)
    reader.onload=()=>resolve(String(reader.result))
    reader.readAsDataURL(new Blob([bytes],{type:mime}))
  })
  return {value,path}
}
export async function imageSource(base:string,href:string,root:string,signal:AbortSignal){
  return (await asset(base,href,root,signal)).value
}
async function styles(base:string,text:string,root:string,signal:AbortSignal){
  for(const [token,href] of [...text.matchAll(/url\(\s*['"]?([^'")]+?)['"]?\s*\)/gi)].slice(0,64)){
    if(href.startsWith('data:'))continue
    try{text=text.replace(token,'url("'+await imageSource(base,href,root,signal)+'")')}catch{}
  }
  return text
}
export async function documentAssets(html:string,base:string,root:string,signal:AbortSignal){
  // Parse in an inert template. Nothing is attached to the trusted view.
  const template=document.createElement('template')
  template.innerHTML=html
  const tree=template.content
  tree.querySelectorAll('script,base,object,embed,iframe,meta[http-equiv]').forEach(node=>node.remove())
  for(const node of [...tree.querySelectorAll('style,link[rel=stylesheet],img[src]')].slice(0,96)){
    signal.throwIfAborted()
    try{
      if(node.tagName==='IMG'){
        node.removeAttribute('srcset')
        node.setAttribute('src',await imageSource(base,node.getAttribute('src')!,root,signal))
      }else{
        const css=node.tagName==='STYLE'?{value:node.textContent??'',path:base}:
          await asset(base,node.getAttribute('href')!,root,signal,true)
        const style=document.createElement('style')
        style.textContent=(await styles(css.path,css.value,root,signal)).replace(/<\/style/gi,'<\\/style')
        node.replaceWith(style)
      }
    }catch{node.remove()}
  }
  return template.innerHTML
}
