import vm from 'node:vm'

// All promises and resolver functions stay inside the VM. IPC carries JSON only.
const program = `
const studioRequest = (() => {
  const jobs = new Map()
  let sequence = 0
  const holds=new Map()
  function begin({id, request}) {
    const job = {pending:new Map(),messages:[],count:0}
    jobs.set(id,job)
    const ctx = Object.freeze({
      keepAlive(reason){
        if(typeof reason!=='string'||!reason.trim()||reason.length>100||holds.size>=32)throw Error('Invalid hold')
        const token=++sequence
        holds.set(token,reason)
        return ()=>{holds.delete(token)}
      },
      project:Object.freeze({
        text(base, options) { return ctx.services.call({ projectText: true }, { base, create: options?.create === true }) },
        verify(base,name,revision,text){return ctx.services.call({projectVerify:true},{base,name,revision,text})},
        list(base,folder=''){return ctx.services.call({projectList:true},{base,folder})}
      }),
      services:Object.freeze({
      call(service,payload={},options={}) {
        if(!jobs.has(id)||++job.count>32)return Promise.reject(Error("UNAVAILABLE"))
        return new Promise((resolve,reject)=>{
          const token=++sequence
          job.pending.set(token,{resolve,reject})
          job.messages.push({token,service,payload,version:options.version})
        })
      }
    })})
    Promise.resolve().then(()=>execute(request,ctx)).then(
      value=>{job.result={value:value??null}},
      ()=>{job.result={error:"Extension execution failed"}}
    )
  }
  globalThis.studioDrain=id=>{
    const job=jobs.get(id)
    if(!job)return ''
    if(job.result){
      jobs.delete(id)
      return JSON.stringify({...job.result,held:holds.size>0})
    }
    if(!job.pending.size){
      jobs.delete(id)
      return JSON.stringify({error:'Unresolved execution'})
    }
    return JSON.stringify({calls:job.messages.splice(0)})
  }
  return function(packet){
    const {id,reply}=packet
    if(packet.cancel){jobs.delete(id);return}
    if(!reply)begin(packet)
    else{
      const job=jobs.get(id)
      const handler=job?.pending.get(reply.token)
      if(!handler)return
      job.pending.delete(reply.token)
      if(reply.error)handler.reject(Error(reply.error))
      else handler.resolve(reply.value)
    }
  }
})()
`
let scope
const evaluate = (source) => vm.runInContext(source, scope, { timeout: 1000 })
process.on('message', (packet) => {
  const { id, request, reply } = packet
  try {
    if (packet.source !== undefined) {
      scope = vm.createContext(Object.create(null), {
        codeGeneration: { strings: false, wasm: false },
        microtaskMode: 'afterEvaluate',
      })
      evaluate(
        '"use strict";\n' +
          program +
          '\n' +
          packet.source +
          '\n;if(typeof execute!=="function")throw Error("Missing execute")',
      )
    }
    evaluate(
      'studioRequest(JSON.parse(' +
        JSON.stringify(JSON.stringify({ id, request, reply, cancel: packet.cancel })) +
        '))',
    )
    if (packet.cancel) return
    const raw = evaluate('studioDrain(' + JSON.stringify(id) + ')')
    if (typeof raw !== 'string' || raw.length > 4 * 1024 * 1024) throw Error('Invalid result')
    if (!raw) return
    const result = JSON.parse(raw)
    if (result.calls) {
      for (const call of result.calls) process.send({ id, call })
    } else
      process.send({ id, value: result.value, error: result.error, held: result.held === true })
  } catch {
    process.send({ id, error: 'Extension execution failed' })
  }
})
