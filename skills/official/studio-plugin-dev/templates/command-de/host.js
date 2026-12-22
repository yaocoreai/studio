function execute({ command }) {
  if (command !== 'hello') throw Error('Unbekannter Befehl')
  return { message: 'Hallo, Studio!' }
}
