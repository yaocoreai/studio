import { report } from './output.mjs'
import { approvalTerminal } from '../services/install-trust.mjs'
import fs from 'node:fs'
import { dirname, resolve } from 'node:path'
import { loadProvider } from '../services/providers.mjs'
import { inside, exists, json } from '../services/files.mjs'
import { check } from '../contracts/index.mjs'

export async function runProviderCommand(owner, command, root, args, jsonOutput = false) {
  check(
    process.stdin.isTTY && process.stderr.isTTY && owner.server.commands.includes(command),
    "Use a local terminal",
  )
  const provider = await loadProvider(owner)
  function checkOutput(p) {
    check(
      args.some((arg) => resolve(arg) === p) &&
        !exists(p) &&
        !inside(root, p) &&
        fs.realpathSync(dirname(p)) === dirname(p),
      "Select an unused output path outside the project",
    )
  }
  const {terminal, prompt: ask} = approvalTerminal(process.stdin, process.stderr)
  const prompt = (label, options) =>
    ask(label + (options?.echo === true ? '' : ' (input hidden)'), options)
  // Older provider commands may print their own progress. Reserve stdout for
  // the result in JSON mode, then restore it before rendering that result.
  const write = process.stdout.write
  let result
  try {
    if (jsonOutput) process.stdout.write = process.stderr.write.bind(process.stderr)
    result = await provider[command](root, args, {
      prompt,
      translate: (text) => text,
      checkOutput,
      readInput(p, limit) {
        check(
          args.some((arg) => resolve(arg) === p) && fs.lstatSync(p).size < limit,
          "Invalid input file",
        )
        return json(p)
      },
      createOutput(p, data) {
        checkOutput(p)
        fs.writeFileSync(p, JSON.stringify(data), { flag: 'wx', mode: 0o600, flush: true })
        return json(p)
      },
    })
  } finally {
    process.stdout.write = write
    terminal.close()
  }
  return report('Extension command', result, jsonOutput)
}
