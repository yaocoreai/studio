import { join } from 'node:path'
import { userStudioHome } from '../services/files.mjs'
import { registerWorker } from '../services/update-lock.mjs'
import { performSwap } from './release.mjs'

const mutex = join(userStudioHome(), '.updating')
registerWorker(mutex)
performSwap(mutex, process.argv[2])
