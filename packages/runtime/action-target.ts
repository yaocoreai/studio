type Receiver = {
  origin: string
  commands: Set<string>
  resourcePath?: string
}

// Retained editors still advertise commands. Never broadcast, or fall back to a different file.
export function actionTarget<W extends { closed: boolean }>(
  connections: Map<W, Receiver>,
  origin: string,
  id: string,
  path?: string,
): W {
  let target: W | undefined
  for (const [win, receiver] of connections) {
    if (win.closed || receiver.origin !== origin || !receiver.commands.has(id)) continue
    if (path !== undefined && receiver.resourcePath !== undefined && receiver.resourcePath !== path)
      continue
    if (target) throw Error('VIEW_UNAVAILABLE')
    target = win
  }
  if (!target) throw Error('VIEW_UNAVAILABLE')
  return target
}
