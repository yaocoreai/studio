import type { API, Item } from './index'
import { projectArchive, watchFiles, type Change } from './files'

export type ProjectTemplate = Record<string, string | Record<string, unknown>>
export type ProjectText = { text: string; revision: string; editableText: boolean }
export type ProjectSave = { revision: string; text?: string; protectedFields: boolean }

// Paths here are a convenience. Authorization and file filtering always run on the server.
/**
 * Filtered project operations require matching services and read/write permissions. Save with the last read revision.
 * @example
 * const files = projectFiles(useStudio(), item.path)
 * const read = () => files.read('index.md')
 */
export function projectFiles({ api }: Pick<API, 'api'>, root: string) {
  function validate(name: string) {
    if (!name || /[\\\0]/.test(name) || name.split('/').some((p) => !p || p === '.' || p === '..'))
      throw Error("Invalid project path")
  }
  validate(root.replace(/^\//, ''))
  function path(name: string) {
    validate(name)
    return root + '/' + name
  }
  return {
    create: (template: ProjectTemplate) =>
      api('save', { path: root, directory: true, text: '', template }),
    /** Request optional file size and timestamps without resolving absolute paths. */
    list: (folder = '', signal?: AbortSignal, options?: { metadata?: boolean }): Promise<Item[]> =>
      api('list', { path: folder ? path(folder) : root, ...(options?.metadata ? {metadata:true} : {}) }, signal),
    read: (name: string, signal?: AbortSignal): Promise<ProjectText> =>
      api('read', { path: path(name) }, signal),
    save: (name: string, text: string, revision?: string): Promise<ProjectSave> =>
      api('save', { path: path(name), text, revision, returnRead: true }),
    watch: (listener: (changes: Change[]) => void) =>
      watchFiles((events) => {
        const changes = events.filter(
          (e) => e.type === 'reset' || e.path === root || e.path.startsWith(root + '/'),
        )
        if (changes.length) listener(changes)
      }),
    async pack(signal?: AbortSignal) {
      return (await projectArchive(root, undefined, signal)).blob()
    },
    async unpack(file: Blob, signal?: AbortSignal): Promise<string> {
      return (await (await projectArchive(root, file, signal)).json()).path
    },
  }
}

/**
 * Search stops at package projects unless mode is filesystem. Use kind openable for files and projects.
 * Each method still requires its host operation and permission.
 * @example
 * const files = fileSystem(useStudio())
 * const find = (query: string) => files.search(query)
 */
export function fileSystem({ api }: Pick<API, 'api'>) {
  return {
    list: (path = '', signal?: AbortSignal): Promise<Item[]> => api('list', { path }, signal),
    read: (path: string, signal?: AbortSignal): Promise<ProjectText> =>
      api('read', { path }, signal),
    write: (path: string, text: string, revision?: string): Promise<ProjectSave> =>
      api('save', { path, text, revision, returnRead: true }),
    rename: (path: string, name: string): Promise<string> => api('rename', { path, name }),
    transfer: (path: string, target: string, move = false): Promise<string> =>
      api('transfer', { path, target, move }),
    search: (
      query: string,
      opts: { scope?: string; kind?: string; suffix?: string; mode?: 'resource' | 'filesystem' } = {},
      signal?: AbortSignal,
    ): Promise<{ items: Item[]; total: number; partial: boolean }> =>
      api('search', { ...opts, query, details: true }, signal),
    watch: watchFiles,
  }
}
