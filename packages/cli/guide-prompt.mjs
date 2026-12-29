import { createInterface } from 'node:readline'
import { cliText, userLanguage } from '../services/language.mjs'

// Called only by the terminal that owns the new server, after releasing the launch lock.
export async function promptGuide(prepare, input = process.stdin, output = process.stdout) {
  const language = userLanguage()
  const t = (text) => cliText(text, language)
  let terminal, proposal
  try {
    proposal = prepare()
    if (!proposal) return
    terminal = createInterface({ input, output, terminal: !!input.isTTY })
    terminal.once('SIGINT', () => terminal.close())
    output.write(t('Add Studio commands and plugin development guidance to AGENTS.md?') + '\n')
    output.write(proposal.text + '\n')
    if(proposal.develop) output.write('D = '+t('Trust local development')+' · '+t('Enable project services')+' · '+t('Build dependencies run as your OS user. Allow local plugin builds and updates without prompts.')+'\n')
    output.write(t('Enable for this folder? [y/N]') + ' ')
    for await (const line of terminal) {
      if(proposal.develop && /^d$/i.test(line.trim())){
        proposal.develop()
        output.write(t('Guide saved. Reload project instructions in existing AI sessions.')+'\n')
        return
      }
      if (/^y(es)?$/i.test(line.trim())) {
        proposal.apply()
        output.write(t('Guide saved. Reload project instructions in existing AI sessions.') + '\n')
        return
      }
      if (/^(no?)?$/i.test(line.trim())) return proposal.dismiss()
      output.write(t('Enable for this folder? [y/N]') + ' ')
    }
  } catch {
    output.write(t('Could not update AGENTS.md. Check Workbench settings.') + '\n')
  } finally {
    terminal?.close()
    proposal?.close?.()
  }
}
