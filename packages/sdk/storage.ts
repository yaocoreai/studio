import type { API } from './index'

export type StorageArea = 'config' | 'cache' | 'data'
export type StorageJSON =
  null | boolean | number | string | StorageJSON[] | { [key: string]: StorageJSON }
export type StorageValue = StorageJSON | Uint8Array

/**
 * Access private plugin settings, disposable cache or durable data without filesystem paths.
 * @example
 * const settings = pluginStorage(useStudio(), 'config')
 * const current = await settings.read('theme')
 * await settings.write('theme', 'dark', current?.revision ?? null)
 */
export function pluginStorage({ api }: Pick<API, 'api'>, area: StorageArea) {
  const request = (action: string, fields = {}) =>
    api('pluginStorage', { version: 1, area, action, ...fields })
  return {
    list: (): Promise<string[]> => request('list'),
    async read(key: string): Promise<{ value: StorageValue; revision: string } | null> {
      const result = await request('read', { key })
      if (!result) return null
      const value =
        result.format === 'bytes'
          ? Uint8Array.from(atob(result.value), (c) => c.charCodeAt(0))
          : result.value
      return { value, revision: result.revision }
    },
    async write(key: string, value: StorageValue, revision: string | null): Promise<string> {
      if (value instanceof Uint8Array) {
        if (value.length > 1024 * 1024) throw Error('STORAGE_LIMIT')
        let binary = ''
        for (let i = 0; i < value.length; i += 8192)
          binary += String.fromCharCode(...value.subarray(i, i + 8192))
        return request('write', { key, revision, format: 'bytes', value: btoa(binary) })
      }
      return request('write', { key, revision, format: 'json', value })
    },
    async remove(key: string, revision: string): Promise<void> {
      await request('remove', { key, revision })
    },
  }
}
