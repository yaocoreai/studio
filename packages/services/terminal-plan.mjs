// Terminal plans may contain names from a foreign package. Keep control
// characters and line breaks from impersonating another prompt or field.
function safeText(value) {
  const text = String(value)
  return /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(text)
    ? text.replace(
        /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu,
        (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
      )
    : text
}

function fieldLabel(key) {
  const words = key.replace(
    /([a-z])([A-Z])/g,
    (_, lower, upper) => lower + ' ' + upper.toLowerCase(),
  )
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function formatTerminalPlan(title, fields) {
  const lines = ['Studio · ' + title]
  const scalar = (value) => value === null || typeof value !== 'object'
  function render(value, depth, label, key) {
    if (value === undefined) return
    const indent = '  '.repeat(depth)
    const prefix = label ? safeText(label) + ': ' : ''
    if (typeof value === 'string' && key === 'text' && value.includes('\n')) {
      lines.push(indent + safeText(label))
      for (const line of value.split('\n')) lines.push(indent + '  ' + safeText(line))
    } else if (scalar(value)) {
      const translated =
        typeof value === 'string' &&
        ['operation', 'origin', 'level', 'type', 'runtime'].includes(key)
          ? fieldLabel(value)
          : value
      lines.push(indent + prefix + safeText(translated))
    } else if (Array.isArray(value) && value.every(scalar)) {
      lines.push(indent + prefix + (value.length ? value.map(safeText).join(', ') : 'None'))
    } else {
      if (label) lines.push(indent + safeText(label))
      const nested = label ? depth + 1 : depth
      if (Array.isArray(value)) {
        for (const entry of value) {
          const start = lines.length
          render(entry, nested + 1)
          if (lines.length > start) {
            lines[start] = '  '.repeat(nested) + '• ' + lines[start].trimStart()
          }
        }
      } else {
        for (const [key, entry] of Object.entries(value)) {
          render(entry, nested, fieldLabel(key), key)
        }
      }
    }
  }
  render(fields, 1)
  return lines.join('\n') + '\n'
}

export function formatDevelopmentPlan(plan) {
  const { security, action, id, version, packageName, source, environment, ...capabilities } = plan
  const { origin, level, findings, action: guidance } = security
  return formatTerminalPlan(
    action === 'deploy' ? 'Extension deployment' : 'Extension preview',
    {
      extension: id + ' ' + version,
      packageName,
      sourceDirectory: source,
      installationEnvironment: environment,
      ...capabilities,
      securityReview: {
        origin,
        level,
        grantedServices:
          JSON.stringify(security.services) === JSON.stringify(capabilities.services)
            ? undefined
            : security.services,
        findings,
        guidance,
      },
    },
  )
}

export function formatInstallPlan(plan) {
  const { action, home, root, members, id, ...details } = plan
  return formatTerminalPlan(
    'Installation authorization',
    {
      operation: action,
      installationEnvironment: home,
      workspace: root,
      extension: id,
      ...details,
      ...(members?.length ? { extensions: members } : {}),
    },
  )
}
