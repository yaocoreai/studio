import { installationRequest, clearKeys } from './envelope.mjs'
import { embedRuntimeScript } from '@studio/sdk/server'
import { zipSync } from 'fflate'
import {
  deployCloud,
  deliverySessions,
  prepareSource,
  processSessions,
} from '@sitenera/studio-runtime'
import { execute as resources, deactivate as revoke } from './host.mjs'

const processes = processSessions()
const delivery = deliverySessions(zipSync, embedRuntimeScript)
export async function execute(request, ctx) {
  if (['cloud', 'process', 'source'].includes(request.command)) {
    try {
      const payload = { ...request.payload }
      delete payload.setup
      if (request.command !== 'source') {
        if (payload.operation === 'seal')
          return JSON.stringify(await installationRequest(request.command, payload))
        if (payload.operation === 'install')
          payload.setup = await installationRequest(request.command, payload)
      }
      if (request.command === 'cloud') return JSON.stringify(await deployCloud(payload, ctx))
      if (request.command === 'process') return JSON.stringify(await processes.call(payload, ctx))
      return JSON.stringify(await prepareSource(request.payload, ctx))
    } catch (error) {
      const known = [
        'setup',
        'profile',
        'database',
        'media',
        'environment',
        'occupied',
        'service',
        'prepare',
        'disabled',
        'cancelled',
        'git',
        'npm',
        'tools',
        'busy',
        'invalid',
        'unsupported',
        'stale',
        'unsafe',
        'incomplete',
        'changed',
      ]
      return JSON.stringify({
        error: known.includes(error.message) ? error.message : 'failed',
      })
    }
  }
  if (request.command === 'delivery') return delivery.call(request.payload, ctx)
  return resources(request, ctx, delivery)
}
export async function deactivate() {
  clearKeys()
  revoke()
  await Promise.all([delivery.dispose(), processes.dispose()])
}

export function activate() {
  return { execute, dispose: deactivate }
}
