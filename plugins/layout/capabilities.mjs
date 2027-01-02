export default function ({ service, action, event, context }) {
  for (const [key, label] of [
    ['theme', "Theme"],
    ['language', "Language"],
  ]) {
    service('get-' + key, label, {}, 'string')
    context(key, label, 'string', undefined, 'get-' + key)
    event(key + '-changed', label, undefined, 'get-' + key)
  }
  service('list-navigation', "Navigation entries", {}, [{ owner: 'string', id: 'string' }])
  service(
    'list-extensions',
    "Active extensions",
    {},
    [{ id: 'string', title: 'string' }],
  )
  event(
    'extensions-changed',
    "Extensions changed",
    undefined,
    'list-extensions',
  )
  action('open-settings', "Open settings", {
    'pluginId?': 'string',
    'type?': 'string',
    'resourceKind?': 'string',
    'fileRule?': 'string',
  })
  action('open-help', "Search help", { 'query?': 'string' })
  action(
    'show-prompt',
    "Global confirmation, input, selection or preview",
    {
      title: 'string',
      confirm: 'string',
      'message?': 'string',
      'destructive?': 'boolean',
      'disabled?': 'boolean',
      'external?': 'boolean',
      'input?': { label: 'string', placeholder: 'string', 'value?': 'string' },
      'select?': { label: 'string', items: [{ value: 'string', label: 'string' }] },
      'preview?': [{ label: 'string', before: 'string', after: 'string' }],
      'error?': 'string',
    },
    'show-prompt',
    undefined,
    { confirmed: 'boolean', value: 'string', choice: 'string' },
  )
  action('navigate', "Navigate", { id: 'string' })
  action('notify', "Notify", { message: 'string' })
}
