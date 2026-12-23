function execute({ command, payload }) {
  if (command === 'name') {
    const name = payload.trim()
    if (!name || /[\\/:*?"<>|\x00-\x1f]/.test(name) || name === '.' || name === '..') throw Error()
    return name
  }
  throw Error()
}
