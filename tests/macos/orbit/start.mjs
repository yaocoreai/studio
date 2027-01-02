import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { homedir } from 'node:os'
if (process.argv[2] !== 'start') throw Error('Expected start')
execFileSync('/usr/bin/open', [
  '-n',
  join(homedir(), 'Applications', 'Orbit.app'),
  '--env',
  'HOME=' + homedir(),
  '--env',
  'TMPDIR=' + process.env.TMPDIR,
])
