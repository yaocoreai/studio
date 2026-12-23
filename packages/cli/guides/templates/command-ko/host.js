function execute({ command }) {
  if (command !== 'hello') throw Error('알 수 없는 명령')
  return { message: '안녕하세요, Studio!' }
}
