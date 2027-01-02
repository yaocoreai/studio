import { execFileSync } from 'node:child_process'
import { select } from './test-plan.mjs'
const [mode, ...args] = process.argv.slice(2)
const run = (...argv) => execFileSync(process.execPath, argv, { stdio: 'inherit' })
for (const suite of mode === 'all' ? ['integration', 'e2e'] : [mode]) {
  const { build, files, browser, skip } = select(suite, args)
  if (!files.length) throw Error('Empty suite')
  if (build && mode !== 'all') run('tools/build.mjs', '--incremental')
  console.log(suite, files.length, 'files')
  run(
    '--test',
    '--test-concurrency=' + (browser ? 1 : 2),
    ...(skip.length ? ['--test-skip-pattern=^(' + skip.join('|') + ')'] : []),
    ...files,
  )
}
