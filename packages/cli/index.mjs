#!/usr/bin/env node
import { cliText } from '../services/language.mjs'
import { main } from './main.mjs'
main(process.argv.slice(2)).catch((error) => {
  let message = error.message
  try {
    message = cliText(message)
  } catch {
    /* Keep the original configuration error. */
  }
  console.error('Studio · ' + message)
  process.exitCode = 1
})
