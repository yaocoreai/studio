import { check } from '@studio/sdk/server'
import { privateAction } from './actions.mjs'
import { vault } from './vault.mjs'

export function activate(opts) {
  const service = vault(opts)
  return {
    invoke: service.access.invoke,
    reconcile: service.access.reconcile,
    filters: service.filters,
    requestLimit: 720896,
    uploadLimit: 64 * 1024 * 1024,
    handle(files, body, upload) {
      const args = upload
        ? { ...JSON.parse(decodeURIComponent(upload)), action: 'import', bytes: body }
        : JSON.parse(body)
      check(upload || args.action !== 'import')
      if (['grantPreview', 'grantDecision', 'grantList', 'grantClear', 'grantRevoke'].includes(args.action))
        return service.access.manage(args)
      return privateAction(files, service, args, opts.readonly)
    },
    dispose: service.lock,
  }
}

export { rotate } from './rotate.mjs'

// The installation verifier owns a short-lived connection, never a workbench session.
export async function verifyInstall({digest,challenge,prompt,root,recovery}) {
  let needsCode = false
  const service = vault({root,readonly:false,onCodeRequired() {
    needsCode = true
    throw Error('Authentication code required')
  }})
  try {
    const status = service.run({action:'status'})
    check(!recovery || status.exists,'Vault unavailable')
    check(status.ready,'SQLCipher driver unavailable')
    const password=await prompt(status.exists?'Current master password':'New master password',
      status.exists ? undefined : { repeat:'Repeat new master password' })
    if(!status.exists){
      check(password.length>=12 && password===await prompt('Repeat new master password'),'Passwords differ or contain fewer than 12 characters')
      service.run({action:'create',local:true,password})
    }else{
      check(status.local,'Register a local daily key in the vault first')
      // The second factor is stored inside the encrypted vault. Close the
      // first attempt before waiting for terminal input, then verify both.
      try {
        service.run({action:'unlock',password})
      } catch (error) {
        if (!needsCode) throw error
        service.run({action:'unlock',password,code:await prompt('Authentication or recovery code')})
      }
    }
    return {digest,challenge}
  }finally{service.lock()}
}
