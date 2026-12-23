// Demonstrates synchronous filters on fictional data. Not an encryption vault.
export function activate() {
  const match = (path) => path.endsWith('.private')
  const reject = () => {
    throw Error('PROTECTED_RESOURCE')
  }
  let owners = new Set()
  return {
    endpoint: '/reader-status',
    requestLimit: 1024,
    handle() {
      return { status: 'Private channel' }
    },
    reconcile(active) {
      owners = new Set(active.map((p) => p.id))
    },
    dispose() {
      owners.clear()
    },
    invoke(command, payload, caller) {
      if (command !== 'status' || !owners.has(caller.id)) throw Error('PERMISSION_DENIED')
      return 'Connected · ' + caller.id
    },
    filters: [
      {
        slot: 'file.afterRead',
        match,
        apply: (_path, data) => ({
          revision: data.revision,
          text: '[redacted]',
          editableText: false,
        }),
      },
      ...['file.beforeWrite', 'file.beforeExport', 'file.beforeImport'].map((slot) => ({
        slot,
        match,
        apply: reject,
      })),
    ],
  }
}
export function execute(command, payload, context) {
  if (command === 'status') return context.invoke()
  if (command !== 'lookup') throw Error('INVALID_INPUT')
  return 'from backend'
}

export function diagnose() {
  console.log('Reader ready')
}
