/** Serialize activation for each generation; never replay an interrupted mutation. */
export function lifecycle(hosts) {
  const entries = new Map()
  const retiring = new Map()
  function deactivate(plugin) {
    const id = plugin.id
    if (retiring.has(id)) return retiring.get(id)
    entries.delete(id)
    const done = hosts.retire(id, plugin.lifecycle?.deactivate).finally(() => retiring.delete(id))
    retiring.set(id, done)
    return done
  }
  async function activate(plugin, code, call) {
    while (retiring.has(plugin.id)) await retiring.get(plugin.id)
    let entry = entries.get(plugin.id)
    if (entry?.code === code && (entry.pending || hosts.children.has(plugin.id))) return entry.ready
    entry = { code, pending: true }
    entries.set(plugin.id, entry)
    entry.ready = (async () => {
      if (plugin.lifecycle?.activate)
        await hosts.run(
          plugin.id,
          code,
          {
            kind: 'lifecycle',
            command: plugin.lifecycle.activate,
            payload: {},
          },
          true,
          call,
          plugin.lifecycle?.deactivate,
        )
    })().finally(() => {
      entry.pending = false
    })
    try {
      await entry.ready
    } catch (error) {
      if (entries.get(plugin.id) === entry) entries.delete(plugin.id)
      throw error
    }
  }
  return { activate, deactivate }
}
