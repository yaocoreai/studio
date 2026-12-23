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

// The terminal verifier owns a short-lived connection, never a workbench session.
export async function verifyInstall({digest,challenge,prompt,root,recovery}) {
  const service = vault({root,readonly:false})
  try {
    const status = service.run({action:'status'})
    check(!recovery || status.exists,'Vault unavailable')
    check(status.ready,'SQLCipher driver unavailable')
    check(await prompt('Type APPROVE to authorize this plan') === 'APPROVE','Canceled')
    const password=await prompt(status.exists?'Current master password':'New master password')
    if(!status.exists){
      check(password.length>=12 && password===await prompt('Repeat new master password'),'Passwords differ or contain fewer than 12 characters')
      service.run({action:'create',local:true,password})
    }else{
      check(status.local,'Register a local daily key in the vault first')
      service.run({action:'unlock',password,code:await prompt('Authentication code (press Enter if disabled)')})
    }
    return {digest,challenge}
  }finally{service.lock()}
}
