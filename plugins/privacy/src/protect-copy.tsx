import { useKeybinding } from '@studio/sdk/react'
import { usePublicAction } from '@studio/sdk/react'
import { ProtectFields } from './fields'
import { useState } from 'react'
import type { ProjectContext } from './selection'
import { Button, LoadingState, EmptyState, ErrorState, InlineMessage, DialogActions, Modal } from '@studio/ui'
import { useCommand, useData, useStudio, type Item } from '@studio/sdk/react'
import { useAccess } from './access'
import { Vault } from './vault'
import { request } from './request'

type Operation = 'encrypt' | 'decrypt' | 'redact'
type Row = { item: Item; operations: Operation[]; owner: string }
const labels = { encrypt: 'Encrypt file', decrypt: 'Decrypt file', redact: 'Redact fields' }

function ProjectPicker({ root, close, select }: {
  root: Item
  close: () => void
  select: (row: Row, operation: Operation) => void
}) {
  const { data, error } = useData<Row[]>((signal) =>
    request('projectTargets', { project: { path: root.path, type: root.projectType??(root.dir?'directory':'file') } }, undefined, signal),
    [root.path, root.projectType])
  return (
    <Modal title="Privacy" open onOpenChange={open => { if (!open) close() }}>
      <div className="scroll space-y-3 p-5">
        <strong>{root.name}</strong>
        {error ? <ErrorState>{error}</ErrorState> : !data ? <LoadingState>Reading…</LoadingState> :
          !data.length ? <EmptyState>No files found</EmptyState> : data.map(row => (
            <div key={row.item.path} className="space-y-1">
              <p className="break-all">{root.dir?row.item.path.slice(root.path.length + 1):root.name}</p>
              <div className="flex flex-wrap gap-2">
                {row.operations.map(op => (
                  <Button key={op} variant="outline" onClick={() => select(row, op)}>{labels[op]}</Button>
                ))}
              </div>
            </div>
          ))}
      </div>
    </Modal>
  )
}

export function ProtectCopy() {
  const [item, choose] = useState<Item>(),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  const [root, pick] = useState<Item>()
  const [project, bind] = useState<ProjectContext>()
  const s = useStudio()
  const access = useAccess()
  const [operation, mode] = useState('encrypt')
  const fields = operation === 'fields'
  const decrypt = operation === 'decrypt'
  const { data: source, error: problem } = useData(
    async () =>
      item && access && !fields
        ? request(decrypt ? 'inspectEncrypted' : 'inspectSource', {
            project,
            path: item.path,
            token: access.token,
          })
        : undefined,
    [item?.path, access?.token, operation],
  )
  function start(target: Item, action: 'encrypt' | 'decrypt' | 'fields', context?: ProjectContext) {
    if (item || busy || !target?.path || target.dir || target.blocked) return false
    if (s.readonly || s.state['dirty:' + target.path]) {
      s.notice(s.readonly ? "Read-only window" : "Save the file first", 'warning')
      return false
    }
    if (action === 'decrypt' ? !target.guarded : target.readOnly || target.guarded) return false
    bind(context)
    pick(undefined)
    mode(action)
    fail('')
    choose(target)
  }
  function activeFile(operation: 'encrypt' | 'fields') {
    const target = (s.state.tabs || []).find((tab: Item) => tab.path === s.state.active)
    if (
      s.page !== 'explorer' ||
      !target ||
      target.dir ||
      target.blocked ||
      target.guarded ||
      target.readOnly ||
      target.sourceBlob
    ) {
      s.notice("Open an editable file first", 'warning')
      return
    }
    return start(target, operation)
  }
  useKeybinding('privacy.encrypt', () => activeFile('encrypt'))
  useKeybinding('privacy.redact', () => activeFile('fields'))
  usePublicAction('privacy.open-protection', ({ item }) => start(item, 'encrypt'))
  usePublicAction('privacy.open-redaction', ({ item }) => start(item, 'fields'))
  useCommand('privacy.protect', (item) => start(item, 'encrypt'))
  useCommand('privacy.decrypt', (item) => start(item, 'decrypt'))
  useCommand('privacy.fields', (item) => start(item, 'fields'))
  function openProject(target: Item) {
    if (busy || item || s.readonly || target?.resourceCapabilities?.['privacy.resource']?.version !== 1 ||
        target.path.startsWith('studio://')) return false
    pick(target)
    return true
  }
  useCommand('privacy.resource', openProject)
  usePublicAction('privacy.open-project', ({ item }) => openProject(item))
  if (root) return <ProjectPicker root={root} close={() => pick(undefined)}
    select={(row, op) => start(row.item, op === 'redact' ? 'fields' : op,
      { path: root.path, type: root.projectType??(root.dir?'directory':'file'), owner: row.owner })} />
  if (!item) return null
  return (
    <Modal
      title={fields ? "Redact fields" : decrypt ? "Decrypt file" : "Encrypt file"}
      open
      onOpenChange={(v) => {
        if (!v && !busy) choose(undefined)
      }}
    >
      <div className="scroll p-5 space-y-3">
        <p className="break-all">{item.path}</p>
        {decrypt && access && source?.target && (
          <p className="break-all">
            Restore plaintext to “{source.target}”. An encrypted copy stays in the vault. AI and other programs can read the plaintext. Locking again will not re-encrypt it.
          </p>
        )}
        {!fields && !decrypt && (
          <p>After verification, the encrypted content replaces the file at the same path. History and external backups remain unchanged.</p>
        )}
        {problem && <p>{problem}</p>}
        {access && fields ? (
          <ProtectFields project={project} item={item} token={access.token} done={() => choose(undefined)} />
        ) : access ? (
          <DialogActions
            confirm={decrypt ? "Confirm file decryption" : "Confirm file encryption"}
            busy={busy}
            onCancel={() => choose(undefined)}
            disabled={!source || !!problem}
            onConfirm={async () => {
              wait(true)
              try {
                const ref = await request(decrypt ? 'decryptFile' : 'encryptFile', {
                  id: source.id,
                  target: source.target,
                  revision: source.revision,
                  project,
                  path: item.path,
                  token: access.token,
                  confirmed: true,
                })
                choose(undefined)
                s.notice(decrypt ? "File decrypted" : "File encrypted", 'success')
                s.run('explorer.encrypted', { previous: item.path, ref })
              } catch (e: any) {
                fail(e.message)
                s.notice(e.message || "Save failed", 'error')
              } finally {
                wait(false)
              }
            }}
          />
        ) : (
          <Vault unlockOnly />
        )}
        {error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
      </div>
    </Modal>
  )
}
