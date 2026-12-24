// A CLI result has one rendering boundary. Structured data stays intact for
// --json; ordinary terminal output presents the same values as readable fields.
import { formatTerminalPlan } from '../services/terminal-plan.mjs'

export function report(title, value, json = false, output = process.stdout) {
  output.write(json
    ? JSON.stringify(value ?? null) + '\n'
    : formatTerminalPlan(title, value ?? { status: 'Completed' }))
}

export function reportText(value, json = false, newline = false) {
  if (json) process.stdout.write(JSON.stringify(value) + '\n')
  else process.stdout.write(value + (newline && !value.endsWith('\n') ? '\n' : ''))
}
