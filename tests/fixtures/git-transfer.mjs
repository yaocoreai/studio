import fs from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

// Pause only the requested Git command. All repository checks still use the real Git binary.
export function mockTransfer(t, temp) {
  const bin = join(temp, 'mock-transfer')
  fs.mkdirSync(bin)
  const original = process.env.PATH
  t.after(() => {
    process.env.PATH = original
  })
  const real = execFileSync('which', ['git'], { encoding: 'utf8' }).trim()
  fs.writeFileSync(
    join(bin, 'git'),
    `#!/bin/sh
case " $* " in
  *" status --porcelain=v2 "*)
    echo status >> "$(dirname "$0")/status-reads"
    exec "${real}" "$@" ;;
  *" diff --no-ext-diff "*|*" log --max-count=61 "*|*" for-each-ref --format=%(objectname) "*|*" stash list "*|*" cat-file blob "*)
    dir=$(dirname "$0")
    if [ -f "$dir/read-pause" ] && printf " %s " "$*" | grep -Fq -- "$(cat "$dir/read-pause")"; then
      echo $$ > "$dir/read-pid"
      exec sleep 180
    fi
    exec "${real}" "$@" ;;
  *" commit-tree "*|*" check-ref-format "*)
    if [ -f "$(dirname "$0")/local-pause" ]; then exec sleep 90; fi
    exec "${real}" "$@" ;;
  *" --progress "*)
    if [ ! -f "$(dirname "$0")/paused" ]; then exec "${real}" "$@"; fi
    printf 'remote: private diagnostic\\nReceiving objects:  25%% (2/8), 1.50 MiB | 2.00 MiB/s\\r' >&2
    exec sleep 90 ;;
  *) exec "${real}" "$@" ;;
esac
`,
    { mode: 0o755 },
  )
  process.env.PATH = bin + ':' + original
  const marker = join(bin, 'paused')
  return {
    statusReads: () =>
      fs.existsSync(join(bin, 'status-reads')) ? fs.statSync(join(bin, 'status-reads')).size : 0,
    pauseRead: (command) => fs.writeFileSync(join(bin, 'read-pause'), command),
    resumeRead: () => fs.unlinkSync(join(bin, 'read-pause')),
    readPid: () => Number(fs.readFileSync(join(bin, 'read-pid'), 'utf8')),
    pauseLocal: () => fs.writeFileSync(join(bin, 'local-pause'), ''),
    resumeLocal: () => fs.unlinkSync(join(bin, 'local-pause')),
    pause: () => fs.writeFileSync(marker, ''),
    resume: () => fs.unlinkSync(marker),
  }
}
