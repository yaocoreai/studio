function execute({ command }) {
  if (command !== 'hello') throw Error('不明なコマンド')
  return { message: 'こんにちは、Studio！' }
}
