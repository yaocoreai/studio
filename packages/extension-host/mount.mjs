// Mount providers have one instance per descriptor. Only the child imports their code.
export async function activateMount(module, { config, sourceUri }) {
  const instance = await module.mount({ config, sourceUri })
  if (
    !instance?.identity ||
    typeof instance.list !== 'function' ||
    typeof instance.read !== 'function'
  )
    throw Error('INVALID_MOUNT')
  return {
    invoke(method, ...args) {
      if (method === 'describe')
        return {
          identity: instance.identity,
          searchable: typeof instance.search === 'function',
          writable: typeof instance.write === 'function',
        }
      if (!['list', 'search', 'read', 'write'].includes(method)) throw Error('UNSUPPORTED')
      return instance[method](...args)
    },
    dispose: () => instance.dispose?.(),
  }
}
