import { join } from 'node:path'
import { environment } from '../../packages/services/environment.mjs'
import { serve } from '../../packages/server/index.mjs'
const home = process.env.HOME
const opts = {
  base: process.cwd(),
  root: join(home, 'work'),
  home: join(home, '.studio'),
  keyBase: home,
}
const app = await serve(opts, environment(opts), 0, true)
process.send(app.url)
process.on('disconnect', () => process.exit(0))
