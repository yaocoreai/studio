export default function ({ service: register, action: interactive }) {
  function implement(row) { row.implements = 'privacy.' + row.id }
  const service = (...args) => implement(register(...args))
  const action = (...args) => implement(interactive(...args))
  service(
    'get-capabilities',
    'Built-in rules only',
    {},
    { localOnly: 'boolean', privateRules: 'boolean', reveal: 'boolean' },
  )
  service(
    'inspect-resource',
    'Check whole-file protection',
    { path: 'string' },
    { guarded: 'boolean' },
    'read',
  )
  service(
    'inspect-text',
    'Inspect with built-in rules',
    { text: 'string' },
    { matched: 'boolean' },
    undefined,
    'pure',
  )
  service(
    'redact-text',
    'Mask with built-in rules only',
    { text: 'string' },
    { text: 'string', redacted: 'boolean' },
    undefined,
    'pure',
  )
  service(
    'validate-redaction',
    'Check for remaining built-in matches',
    { text: 'string' },
    { matched: 'boolean' },
    undefined,
    'pure',
  )
  service('prepare-bearer','Authorize HTTPS API',{base:'string'},'string','privacy.bearer.run','write')
  service('download-bearer','Read authorized bytes',{base:'string',address:'string'},
    {status:'integer',text:'string'},'privacy.bearer.run','read')
  service('read-bearer','Read authorized JSON',{base:'string',address:'string'},
    {status:'integer',text:'string'},'privacy.bearer.run','read')
  service('request-bearer','Send authorized JSON',{base:'string',address:'string',method:'string',body:'string'},
    {status:'integer',text:'string'},'privacy.bearer.run','write')
  service('prepare-transfer','Authorize uploads',{base:'string'},'string','privacy.bearer.run','write')
  service('request-transfer','Send upload data',{base:'string',address:'string',method:'string',body:'string'},
    {status:'integer',text:'string'},'privacy.bearer.run','write')
  const permission = 'privacy.authorize.run'
  service(
    'prepare-grant',
    'Request access',
    { scope: 'string', mode: 'string', minutes: 'integer' },
    'string',
    permission,
  )
  action('approve-grant', 'Confirm access', { ticket: 'string' }, 'approve-grant', permission)
  for (const id of ['grant-status', 'revoke-grant', 'consume-grant'])
    service(id, id, { scope: 'string' }, 'boolean', permission)
  for (const id of ['encrypt', 'decrypt'])
    service(
      id,
      id,
      { data: 'string' },
      'string',
      'privacy.' + id + '.run',
      id === 'encrypt' ? 'write' : 'read',
    )
  service(
    'secret-has',
    'Check private entry',
    { key: 'string' },
    { exists: 'boolean', revision: 'string' },
    'privacy.secrets.read',
  )
  service(
    'secret-set',
    'Store private entry',
    { key: 'string', value: 'string', revision: 'string' },
    'string',
    'privacy.secrets.write',
    'write',
  )
  service(
    'secret-remove',
    'Remove private entry',
    { key: 'string', revision: 'string' },
    'boolean',
    'privacy.secrets.write',
    'write',
  )
  action('open-project', 'Privacy', { path: 'string' }, 'open-project', 'privacy.dialogs.run read')
  action('open-settings', 'Privacy controls', {})
  for (const [id, title] of [
    ['open-protection', 'Protect file'],
    ['open-redaction', 'Redact fields'],
  ])
    action(id, title, { path: 'string' }, id, 'privacy.dialogs.run read')
}
