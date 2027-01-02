import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
export const clientBase = resolve(import.meta.dirname, '../..')
const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const preset = join(clientBase, 'presets/desktop.json')
const config = existsSync(preset) ? read(preset) : {}
export const defaultClient = config.defaultClient
export const bundledClients = new Map()
for (const name of config.clients ?? []) {
  if (!/^[a-z][a-z0-9-]*$/.test(name)) throw Error('Invalid client')
  const directory = join(clientBase, 'clients', name)
  if (!existsSync(join(directory, 'package.json'))) continue
  const { studio } = read(join(directory, 'package.json'))
  if (studio.id !== name || !studio.client?.entry) throw Error('Invalid client manifest')
  bundledClients.set(name, { ...studio.client, directory })
}
// Only the distribution can provide in-process integration and update targets.
export const installation = bundledClients.get(defaultClient)?.installation
export function installedBundle(home) {
  if (!installation || installation.platform !== process.platform) return
  const name = installation.bundle
  if (typeof name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9 ._-]+$/.test(name))
    throw Error('Invalid client bundle')
  return join(home, 'Applications', name)
}
export async function productClient() {
  const client = bundledClients.get(config.defaultClient)
  if (!client?.integration) return
  if (!/^[a-zA-Z0-9_-]+\.mjs$/.test(client.integration)) throw Error('Invalid client integration')
  return import(
    new URL('../../clients/' + config.defaultClient + '/' + client.integration, import.meta.url)
  )
}
