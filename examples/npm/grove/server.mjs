import fs from 'node:fs'
export function activate() {
  return {
    storage({ local }) {
      // Use a private storage driver and retain the host's path and filter checks.
      const disk = Object.create(fs)
      const port = local(disk)
      const read = port.read
      port.read = (...args) => ({ ...read(...args), storage: 'grove' })
      return port
    },
    middleware: [
      {
        operations: ['read'],
        async after(_op, result) {
          return { ...result, via: 'grove' }
        },
      },
    ],
  }
}
