export function execute(id, input, { config, plugins, entries }) {
  switch (id) {
    case 'get-theme':
      return config.theme || 'light'
    case 'get-language':
      return config.language
    case 'list-extensions':
      return plugins
    case 'list-navigation':
      return entries('layout.navigation').map(({ id, owner }) => ({ id, owner }))
    default:
      throw Error('NOT_FOUND')
  }
}
