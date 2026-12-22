import { cliText } from './language.mjs'
import { join } from 'node:path'
import { exists, hash } from './files.mjs'
import { check, idPattern } from '../contracts/index.mjs'

const begin = '<!-- studio:begin -->'
const end = '<!-- studio:end -->'

function hasSkillGuide(text) {
  const start = text.indexOf(begin)
  return (
    start >= 0 &&
    text.indexOf(end) > start &&
    start === text.lastIndexOf(begin) &&
    text.indexOf(end) === text.lastIndexOf(end)
  )
}

// Metadata is untrusted text, never a Markdown fragment or a command.
function summary(value, limit, language) {
  const text = cliText(typeof value === 'string' ? value : '', language)
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .replace(/[<>`]/g, ' ')
    .replace(/ +/g, ' ')
    .trim()
  const chars = Array.from(text)
  return (chars.length > limit ? chars.slice(0, limit - 1).join('') + '…' : text).replace(
    /([\\[\]*_])/g,
    '\\$1',
  )
}

function block(skills, language, newline) {
  const lines = [begin]
  if (skills.length) {
    lines.push(cliText("Skill index. Run the corresponding command only when the task matches.", language))
    for (const { id, meta } of skills) {
      check(idPattern.test(id), 'Invalid skill ID')
      const title = summary(meta.title, 64, language) || id
      const description = summary(meta.description, 120, language)
      lines.push(
        `- **${title}** · \`studio skill show ${id}\`${description ? ' · ' + description : ''}`,
      )
    }
  }
  return [...lines, end].join(newline)
}

const path = 'AGENTS.md'

export function guideRevision(files) {
  try {
    const guide = files.read(path)
    if (hasSkillGuide(guide.text)) return guide.revision
  } catch {}
}

export function projectSkillsEnabled(files) {
  return !!guideRevision(files)
}

export function connectSkills(
  files,
  root,
  { dry = false, language, skills = [], connect = true, revision } = {},
) {
  const previous = exists(join(root, path)) ? files.read(path) : null
  check(!revision || previous?.revision === revision, 'AGENTS.md changed. Refresh settings.')
  const body = previous?.text ?? ''
  const newline = body.includes('\r\n') ? '\r\n' : '\n'
  const index = block(skills, language, newline)
  let text
  if (hasSkillGuide(body)) {
    text = body.slice(0, body.indexOf(begin)) + index + body.slice(body.indexOf(end) + end.length)
  } else {
    check(connect, 'Project skills unavailable')
    check(
      !body.includes(begin) && !body.includes(end),
      "Incomplete or duplicate Studio markers in AGENTS.md. Repair them manually.",
    )
    text = (body ? body + newline : '') + index + newline
  }
  if (text === body) return false
  check(
    !previous || (previous.editableText && hash(body) === previous.revision),
    "Cannot safely append to AGENTS.md. Check the file.",
  )
  if (!dry) {
    files.save({ path, text, revision: previous?.revision }, { requireUnchangedText: true })
    check(files.read(path).text === text, "Cannot verify project skill integration")
  }
  return true
}
