export default function ({ service, action, context, event }) {
  const widget = { owner: 'string', id: 'string', span: 'integer', visible: 'boolean' }
  service('list-widgets', "List widgets", {}, [widget])
  service('get-widget', "Widget details", { owner: 'string', id: 'string' }, widget)
  service(
    'get-visibility',
    "Widget visibility",
    { owner: 'string', id: 'string' },
    'boolean',
  )
  service('get-layout', "Widget layout", {}, [widget])
  context('layout', "Widget layout", [widget], undefined, 'get-layout')
  event('layout-changed', "Widget layout changed", undefined, 'get-layout')
  action('refresh-widget', "Refresh own widget", { id: 'string' })
  action('focus-widget', "Focus own widget", { id: 'string' })
}
