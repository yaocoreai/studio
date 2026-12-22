import { cliText } from '../services/language.mjs'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import fs from 'node:fs'
import { dirname, resolve } from 'node:path'
import { loadProvider } from '../services/providers.mjs'
import { inside, exists, json } from '../services/files.mjs'
import { check } from '../contracts/index.mjs'

export async function runProviderCommand(owner, command, root, args) {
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
  const rl = createInterface({
    input: process.stdin,
    output: new Writable({
      write(c, e, done) {
        done()
      },
    }),
    terminal: true,
    historySize: 0,
  })
  const prompt = async (label) => {
    process.stderr.write(cliText(label) + ' ')
    const answer = await rl.question('')
    process.stderr.write('\n')
    return answer
  }
  rl.on('SIGINT', () => rl.close())
  try {
    return await provider[command](root, args, {
      prompt,
      translate: cliText,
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
    rl.close()
  }
}
