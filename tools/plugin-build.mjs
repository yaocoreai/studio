import { resolve } from 'node:path'
import { buildPlugin } from '../packages/cli/plugin.mjs'
await buildPlugin(resolve(process.argv[2] || '.'))
