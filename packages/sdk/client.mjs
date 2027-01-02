// Public API for a trusted client process. No application code is imported into the invoking CLI.
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { base, digest } from '../services/environment.mjs'
import { check, idPattern } from '../contracts/index.mjs'
import { valid } from '../contracts/index.mjs'
import { packageMeta } from '../contracts/package.mjs'
export { check } from '../contracts/index.mjs'
export { report } from '../cli/output.mjs'
export { cliText, userLanguage } from '../services/language.mjs'
export { discover, desktopInstances, watchDesktopInstances } from '../services/control.mjs'
export {
  managedProjectEnvironment,
  json,
  hash,
  atomic,
  userStudioHome,
  inside,
  exists,
} from '../services/files.mjs'
export const cliDirectory = join(base, 'packages/cli')
export function clientView(path) {
  const pkg = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'))
  const meta = valid(packageMeta(pkg), 'plugin')
  check(!meta.server && !meta.host && !meta.mount, 'Expected a compiled client view')
  return {
    id: meta.id,
    meta,
    active: true,
    type: 'plugin',
    source: 'npm',
    version: meta.version,
    localBuild: true,
    permissions: meta.permissions ?? [],
    path,
    hash: digest(path),
    packageName: pkg.name,
    global: true,
  }
}
export function bundledView(id) {
  check(idPattern.test(id), 'Invalid client')
  return clientView(join(base, 'dist/clients', id))
}
// Both fresh and rediscovered sessions use the same one-shot navigation protocol.
export async function launchUrl(session, mode = 'browser') {
  check(['browser', 'window'].includes(mode), 'Invalid client mode')
  const { ticket } = await session.grant(mode)
  return session.url + '/?studioApp=' + (mode === 'window' ? 'window' : '1') + '#launch=' + ticket
}
export async function navigateTo(session, { mode, port }) {
  check(
    ['browser', 'window'].includes(mode) && Number.isInteger(port) && port > 0 && port <= 65535,
    'Invalid navigation',
  )
  const destination = session.status?.port ?? session.port
  check(Number.isInteger(destination) && destination !== port, 'Invalid destination')
  const { ticket } = await session.grant(mode, port)
  return { destination, ticket }
}
export async function clientSessions(id = process.env.STUDIO_CLIENT_ID) {
  check(
    typeof id === 'string' &&
      idPattern.test(id) &&
      (!process.env.STUDIO_CLIENT_ID || process.env.STUDIO_CLIENT_ID === id),
    'Invalid client',
  )
  const { desktopInstances } = await import('../services/control.mjs')
  return (await desktopInstances()).filter((session) => session.clientId === id && !session.terminal)
}
export async function startSession(client, { root, resource, readonly = false } = {}) {
  check(
    typeof client?.id === 'string' &&
      (!process.env.STUDIO_CLIENT_ID || process.env.STUDIO_CLIENT_ID === client.id) &&
      idPattern.test(client.id) &&
      (!root || !resource),
    'Invalid client session',
  )
  const args = ['--no-open', '-p', '0']
  if (resource) args.push('--global', '--readonly', resource)
  else if (root) args.push('-w', root)
  if (readonly && !resource) args.push('--readonly')
  const { main } = await import('../cli/main.mjs')
  const app = await main(args, false, client)
  return {
    url: app.url,
    port: Number(new URL(app.url).port),
    owned: !!app.server,
    async grant(mode = 'browser', source) {
      const { discover } = await import('../services/control.mjs')
      const session = await discover(undefined, undefined, Number(new URL(app.url).port))
      check(session?.clientId === client.id, 'Client session unavailable')
      return session.grant(mode, source)
    },
    close() {
      if (app.server) {
        app.closeHosts?.()
        app.server.close()
        app.server.closeAllConnections()
      }
    },
  }
}
