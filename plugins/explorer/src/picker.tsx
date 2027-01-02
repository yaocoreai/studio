import { useState } from 'react'
import { InlineMessage, useLabels, Button, Modal, DialogActions } from '@studio/ui'
import { usePublicAction, useData, useStudio, parent, type Item } from '@studio/sdk/react'

type Choice = { folder: boolean; caller: string; finish: (path?: string) => void }
export function Picker() {
  const [choice, set] = useState<Choice>()
  function start(folder: boolean, caller: string, signal: AbortSignal) {
    if (choice || signal.aborted) return false
    return new Promise<string | false>((resolve) => {
      const cancel = () => finish()
      function finish(path?: string) {
        signal.removeEventListener('abort', cancel)
        set(undefined)
        resolve(path ?? false)
      }
      signal.addEventListener('abort', cancel, { once: true })
      set({ folder, caller, finish })
    })
  }
  usePublicAction('explorer.pick-file', (_, caller, signal) => start(false, caller, signal))
  usePublicAction('explorer.pick-folder', (_, caller, signal) => start(true, caller, signal))
  return choice ? <Browser choice={choice} /> : null
}
export function Browser({ choice }: { choice: Choice }) {
  const s = useStudio(),
    l = useLabels()
  const [path, set] = useState('')
  const { data: result, error } = useData(
    async (signal) => ({ path, items: (await s.api('list', { path }, signal)) as Item[] }),
    [path],
  )
  const data = result?.path === path ? result.items : undefined
  return (
    <Modal
      title={
        choice.caller +
        ' · ' +
        (choice.folder ? l('Choose folder') : l('Choose file'))
      }
      open
      onOpenChange={(open) => {
        if (!open) choice.finish()
      }}
    >
      <div className="grid gap-4 p-5">
        <p className="break-all">{path || '/'}</p>
        <div className="grid gap-1 max-h-[50vh] overflow-auto">
          {path && (
            <Button variant="outline" onClick={() => set(parent(path))}>
              ..
            </Button>
          )}
          {error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
          {data
            ?.filter(
              (i) => !i.blocked && !i.guarded && i.name !== '.studio' && (i.dir || !choice.folder),
            )
            .map((i) => (
              <Button
                variant="outline"
                key={i.path}
                className="justify-start"
                onClick={() => (i.dir ? set(i.path) : choice.finish(i.path))}
              >
                <span className="truncate">
                  {i.name}
                  {i.dir ? '/' : ''}
                </span>
              </Button>
            ))}
        </div>
        {choice.folder ? (
          <DialogActions
            confirm={l('Choose folder')}
            disabled={!data}
            onCancel={() => choice.finish()}
            onConfirm={() => choice.finish(path)}
          />
        ) : (
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => choice.finish()}>
              {l('Cancel')}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  )
}
