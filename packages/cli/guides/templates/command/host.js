function execute({ command }) {
  if (command !== 'hello') throw Error('Unknown command')
  return { message: 'Hello, Studio!' }
}
