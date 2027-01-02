// Runs only in the temporary Astro dev server, using WebUnit's own compiler.
export const locatorPlugin = String.raw`
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
// Only trace direct reads and immutable aliases. Do not evaluate template expressions.
function bindingsOf(ast,code) {
  const names = new Map([['Astro','Astro']])
  const helpers=new Map()
  for(const stmt of ast.frontmatter?.program?.body??[]) {
    if(stmt.type==='ImportDeclaration' && stmt.source.value==='@sitenera/runtime/theme/refs.ts')
      for(const s of stmt.specifiers) if(s.type==='ImportSpecifier')helpers.set(s.local.name,s.imported.name)
  }
  function read(expr) {
    if(expr?.type==='CallExpression' && expr.callee.type==='Identifier'){
      const helper=helpers.get(expr.callee.name)
      const args=expr.arguments
      if(helper==='findAsset' && args.length===2 && read(args[0])==='Astro.props.payload'){
        const key=read(args[1])
        if(key)return key+'.asset'
      }
      if(helper==='assetUrl' && args.length===1){
        const key=read(args[0])
        if(key?.endsWith('.asset'))return key+'.url'
      }
      return
    }
    if (expr?.type==='Identifier') return names.get(expr.name)
    if (expr?.type==='ChainExpression') return read(expr.expression)
    if (expr?.type!=='MemberExpression') return
    const base=read(expr.object)
    const field=expr.computed ? expr.property.value : expr.property.name
    if (base && typeof field==='string' && /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(field)) return base+'.'+field
  }
  function bind(pattern,base) {
    if (!base) return
    if (pattern.type==='Identifier') names.set(pattern.name,base)
    if (pattern.type==='ObjectPattern') for (const p of pattern.properties) {
      if (p.type==='Property' && !p.computed && p.key.type==='Identifier') bind(p.value,base+'.'+p.key.name)
    }
  }
  for (const stmt of ast.frontmatter?.program?.body ?? []) {
    if (stmt.type==='VariableDeclaration' && stmt.kind==='const')
      for(const d of stmt.declarations) bind(d.id,read(d.init))
  }
  return (element,nested) => {
    const opening=element.openingElement
    const attrs=opening.attributes
    const img=opening.name.name==='img'
    const images=[]
    const unknown={kind:'ambiguous',image:true}
    for(const attr of attrs){
      const name=attr.name?.name
      if(img && name?.toLowerCase?.()==='srcset') return unknown
      if(!(img && name==='src') && name!=='style') continue
      const node=attr.value
      let expr=node?.expression
      let cssValue=false
      if(name==='style' && expr?.type==='ObjectExpression'){
        const props=expr.properties.filter(p=>['background','backgroundImage','background-image'].includes(p.key?.name??p.key?.value))
        if(!props.length)continue
        if(props.length!==1||expr.properties.some(p=>p.computed||p.type!=='Property'))return unknown
        expr=props[0].value
        cssValue=true
      }
      const target=name==='src'?'src':'background-image'
      function imageField(value){
        const key=read(value)
        const match=key && /^Astro\.props\.payload\.entry\.fields\.([a-zA-Z_][a-zA-Z0-9_-]*)(\.asset(?:\.delivery)?\.url)?$/.exec(key)
        images.push(!nested && match?{kind:'cms',field:match[1],reference:!!match[2],image:true,target}:unknown)
      }
      if(name==='src' && expr && expr.type!=='Literal') {imageField(expr);continue}
      if(name==='style' && expr?.type==='TemplateLiteral' && expr.expressions.length===1){
        const [a,b]=expr.quasis.map(q=>q.value.raw)
        if(/(?:^|;)\s*background(?:-image)?\s*:\s*url\(\s*['"]?$/i.test(cssValue?'background:'+a:a) && /^['"]?\s*\)/.test(b) && !/url\s*\(/i.test(b)){
          imageField(expr.expressions[0]);continue
        }
      }
      const literal=expr??node
      if(!literal) {if(img) return unknown;continue}
      const raw=code.slice(literal.start,literal.end)
      if(name==='style' && !/background(?:-image)?\s*:[^;]*url\s*\(/i.test(cssValue?'background:'+raw:raw)) continue
      if(!/^(['"])[\s\S]*\1$/.test(raw) || expr && expr.type!=='Literal'){images.push(unknown);continue}
      const value=raw.slice(1,-1)
      const urls=[...value.matchAll(/url\(\s*['"]?([^'"()\s]+)['"]?\s*\)/gi)]
      const ref=name==='src'?value:urls.length===1 && urls[0][1]
      if(!ref || !/^\/(?!\/)[a-zA-Z0-9_./-]+(?:[?#][^\s'"(){}]*)?$/.test(ref) || ref.includes('..')){images.push(unknown);continue}
      const start=literal.start+1+(name==='src'?0:urls[0].index+urls[0][0].indexOf(ref))
      images.push({kind:'theme',image:true,target,start,end:start+ref.length})
    }
    if(images.length) return images.length===1 && attrs.every(a=>a.type==='JSXAttribute')?images[0]:unknown
    const children=element.children.filter(x=>x.type!=='JSXText'||x.value.trim())
    const values=[]
    let dynamic=false
    function add(node,target) {
      if (node?.type!=='JSXExpressionContainer') return
      const ref=read(node.expression)
      const match=ref && /^Astro\.props\.payload\.entry\.fields\.([a-zA-Z_][a-zA-Z0-9_-]*)$/.exec(ref)
      if (match && !nested) values.push({field:match[1],target})
      else dynamic=true
    }
    for (const c of children) add(c,'text')
    for (const attr of element.openingElement.attributes) {
      if (attr.type!=='JSXAttribute') dynamic=true
      else add(attr.value,attr.name.name)
    }
    if (values.length===1 && !dynamic && (values[0].target!=='text' || children.length===1))
      return {kind:'cms',...values[0]}
    if (!dynamic && !values.length && children.length===1 && children[0].type==='JSXText') {
      const {start,end}=children[0]
      return {kind:'theme',start,end}
    }
    return {kind:dynamic || values.length ? 'ambiguous' : 'theme',fields:values}
  }
}
const compiler = await import('@astrojs/compiler-rs').catch(() => null)
const root = process.env.SITENERA_THEME_ROOT + '/' + process.env.THEME_DIR + '/'
const locator = {
  name: 'studio-theme-locations',
  enforce: 'pre',
  load(id) {
    if (!compiler || !id.startsWith(root) || !id.endsWith('.astro')) return
    const path = id.slice(root.length)
    if (path.split('/').some(segment=>!segment || segment.startsWith('.'))) return
    if (!/^[a-zA-Z0-9_./-]+$/.test(path)) return
    const code = readFileSync(id,'utf8').replace(/\r\n?/g, '\n')
    const edits = []
    const bindings=[]
    let binding
    function visit(node,nested=false) {
      if (!node || typeof node !== 'object') return
      if (node.type === 'JSXElement') {
        const tag = node.openingElement.name
        if (tag.type === 'JSXIdentifier' && /^[a-z]/.test(tag.name) &&
            !['html','head','body','title','meta','base','link','script','style','slot','template'].includes(tag.name) &&
            code.slice(tag.start,tag.end) === tag.name && code[node.start] === '<') {
          bindings.push([node.start,node.end,binding(node,nested)])
          edits.push([tag.end,' data-studio-src="' + path + ':' + node.start + ':' + node.end + '"'])
        }
      }
      for (const child of Object.values(node)) visit(child,nested || ['ArrowFunctionExpression','FunctionExpression','FunctionDeclaration'].includes(node.type))
    }
    try {
      const ast=compiler.parse(code).ast
      binding=bindingsOf(ast,code)
      visit(ast.body)
    } catch { return }
    if (process.connected && bindings.length<=10000)
      process.send({type:'theme-bindings',path,hash:createHash('sha256').update(code).digest('hex'),bindings})
    if (!edits.length) return
    let cursor = 0
    const parts = []
    for (const [index,attr] of edits.sort((a,b)=>a[0]-b[0])) {
      parts.push(code.slice(cursor,index),attr)
      cursor=index
    }
    return parts.join('') + code.slice(cursor)
  }
}
`

// The embedding view supplies a private port. No access to the parent's DOM or filesystem.
export const locatorClient = String.raw`
(() => {
  if (window.parent === window) return
  let enabled = false, marked = []
  function clear() {
    for (const node of marked) node.removeAttribute('data-studio-highlight')
    marked = []
  }
  const style = document.createElement('style')
  style.textContent = '[data-studio-highlight]{outline:3px solid #0ea5e9!important;outline-offset:-2px!important}'
  document.head.append(style)
  const locationOf = node => {
    const [path, start, end] = node.getAttribute('data-studio-src').split(':')
    return {path,start:Number(start),end:Number(end)}
  }
  const port = window.studioEmbed?.connectPreview(({data}) => {
      clear()
      enabled = data?.enabled === true
      document.documentElement.toggleAttribute('data-studio-locating', enabled)
      if (!enabled || !data.path) return
      const candidates = []
      for (const node of document.querySelectorAll('[data-studio-src]')) {
        const {path,start,end} = locationOf(node)
        if (path !== data.path) continue
        if (data.start == null || (start <= data.start && data.start < end && data.end <= end))
          candidates.push({node,start,end})
      }
      const length = candidates.reduce((min,x)=>Math.min(min,x.end-x.start),Infinity)
      for (const {node,start,end} of candidates) {
        if (data.start == null ? candidates.some(x=>x.node!==node && x.node.contains(node)) : end-start!==length) continue
        node.setAttribute('data-studio-highlight','')
        marked.push(node)
      }
      if (data.start != null && marked.length) {
        const rect = marked[0].getBoundingClientRect()
        if (rect.top<0 || rect.bottom>innerHeight) marked[0].scrollIntoView({block:'center'})
      }
  }, 'sitenera.locate')
  document.addEventListener('click', e => {
    if (!enabled || !e.isTrusted || !(e.target instanceof Element)) return
    const node = e.target.closest('[data-studio-src]')
    if (!node) return
    e.preventDefault()
    e.stopImmediatePropagation()
    const key = node.getAttribute('data-studio-src')
    const matches = [...document.querySelectorAll('[data-studio-src]')].filter(el=>el.getAttribute('data-studio-src')===key)
    port.send({...locationOf(node), tag:node.localName, route:location.pathname, instance:matches.indexOf(node)})
  },true)
  window.addEventListener('pagehide',()=>{clear();port?.close()})
})()
`
