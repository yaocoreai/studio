import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve, isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'

const requests = new Map()
const tasks = new Map()

export function stopRequests() {
  for (const request of requests.values()) request.controller.abort()
  for (const child of tasks.values()) child.kill()
  tasks.clear()
}

export function updateRequest(key, token, value) {
  const request = requests.get(key)
  if (!token) request?.controller.abort()
  else request?.progress.get(token)?.(value)
}

export async function executeRequest(worker, root, key, request, call) {
  const controller = new AbortController()
  const progress = new Map()
  requests.set(key, { controller, progress })
  const ctx = {
    root,
    signal: controller.signal,
    tasks: {
      async start(name, file, args = [], cwd = root) {
        controller.signal.throwIfAborted()
        if (
          !requests.has(key) ||
          !cwd ||
          (!root && !isAbsolute(cwd)) ||
          tasks.has(name) ||
          tasks.size >= 16
        )
          throw Error('TASK_UNAVAILABLE')
        const child = spawn(file, args, { cwd: resolve(root, cwd), stdio: 'ignore', shell: false })
        tasks.set(name, child)
        child.once('close', () => {
          if (tasks.get(name) === child) tasks.delete(name)
        })
        await once(child, 'spawn')
        return name
      },
      list: () => [...tasks.keys()],
      stop: (name) => requests.has(key) && (tasks.get(name)?.kill() ?? false),
    },
    services: {
      async call(service, payload = {}, options = {}) {
        if (!requests.has(key) || progress.size >= 32) throw Error('UNAVAILABLE')
        controller.signal.throwIfAborted()
        options.signal?.throwIfAborted()
        const token = randomUUID()
        const cancel = () => void call(['cancel', key], [token]).catch(() => {})
        options.signal?.addEventListener('abort', cancel, { once: true })
        let failure
        progress.set(token, (value) => {
          try {
            options.onProgress?.(value)
          } catch (error) {
            failure = error
            cancel()
          }
        })
        try {
          return await call(['request', key], [token, service, payload, options.version])
        } finally {
          options.signal?.removeEventListener('abort', cancel)
          progress.delete(token)
          if (failure) throw failure
        }
      },
    },
    project: {
      binary(base, save) {
        return ctx.services.call({ projectBinary: true }, { base, save })
      },
      text(base, options) {
        return ctx.services.call({ projectText: true }, { base, create: options?.create === true })
      },
      verify(base, name, revision, text) {
        return ctx.services.call({ projectVerify: true }, { base, name, revision, text })
      },
      list(base, folder = '') {
        return ctx.services.call({ projectList: true }, { base, folder })
      },
    },
    resources: {
      exportTexts(paths) {
        return ctx.services.call({ localResource: 'exportTexts' }, { path: paths })
      },
      read(path) {
        return ctx.services.call({ localResource: 'read' }, { path })
      },
      list(path) {
        return ctx.services.call({ localResource: 'list' }, { path })
      },
      savedBytes(paths, options) {
        return ctx.services.call({ localResource: 'savedBytes' }, { paths }, options)
      },
      verifySaved(entries, options) {
        return ctx.services.call({ localResource: 'verifySaved' }, { entries }, options)
      },
      checkWrites(paths) {
        return ctx.services.call({ localResource: 'checkWrites' }, { paths })
      },
      previewFile(path) {
        return ctx.services.call({ localResource: 'previewFile' }, { path })
      },
      previewText(path, text) {
        return ctx.services.call({ localResource: 'previewText' }, { path, text })
      },
    },
  }
  try {
    const value = await worker.execute(request, ctx)
    const binary =
      request.command === 'read' &&
      ['cli', 'mcp'].includes(request.resourceChannel) &&
      value?.encoding === 'base64'
    const result = JSON.stringify(value ?? null)
    if (Buffer.byteLength(result) > (binary ? 12 * 1024 * 1024 : 4194304)) throw Error()
    return JSON.parse(result)
  } catch {
    throw Error('Extension execution failed')
  } finally {
    requests.delete(key)
    progress.clear()
  }
}
