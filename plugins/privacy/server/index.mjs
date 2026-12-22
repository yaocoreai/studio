import { check } from '@studio/sdk/server.mjs'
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
