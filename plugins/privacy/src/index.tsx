import { GrantDialog } from './grants'
import { useKeybinding } from '@studio/sdk/react'
import { usePublicAction } from '@studio/sdk/react'
import { Authenticator } from './authenticator'
import { SelectionDialog, SelectionTool } from './selection'
import { ProtectCopy } from './protect-copy'
import { RevealFields } from './fields'
import { Protected } from './protected'
import { Vault } from './vault'
import { deadline, useActivity, lockAccess, useAccess } from './access'
import Preferences from './preferences'
import { useState } from 'react'
import { Counts } from './statistics'
import { GlyphLockKeyhole as LockKeyhole, GlyphLockKeyholeOpen as LockKeyholeOpen } from '@studio/ui'
import { definePlugin, useCommand, useStudio, useTranslation } from '@studio/sdk/react'
import { Button, IconButton, Modal } from '@studio/ui'

function Entry() {
  const studio = useStudio()
  const access = useAccess()
  const t = useTranslation()
  const state = t(access ? "Vault unlocked" : "Vault locked")
  return (
    <IconButton
      label={"Privacy"}
      title={state}
      aria-description={state}
      onClick={() => studio.run('privacy.open')}
    >
      {access ? <LockKeyholeOpen /> : <LockKeyhole />}
    </IconButton>
  )
}

function Status() {
  const s = useStudio()
  const t = useTranslation()
  const access = useAccess()
  return (
    <div className="flex flex-col items-start gap-4">
      <Counts key={access?.id} token={access?.token} />
      <Button variant="outline" onClick={() => s.run('privacy.open')}>
        {access ? "Manage access" : "Open vault"}
      </Button>
    </div>
  )
}
function PrivacyOverlay() {
  useActivity()
  const [open, setOpen] = useState(false)
  const access = useAccess(true)
  const [enrolling, enroll] = useState('')
  useKeybinding('privacy.lock', () => lockAccess())
  useKeybinding('privacy.vault', () => setOpen(true))
  useCommand('privacy.enroll', () => enroll(access?.token || ''))
  usePublicAction('privacy.open-settings', () => setOpen(true))
  useCommand('privacy.open', () => setOpen(true))
  return (
    <>
      {access && enrolling === access.token && (
        <Authenticator token={access.token} close={() => enroll('')} />
      )}
      <GrantDialog />
      <ProtectCopy />
      <SelectionDialog />
      {open && (
        <Modal title={"Privacy"} open onOpenChange={setOpen}>
          <div className="scroll p-5 space-y-3">
            {access ? (
              <>
                <p>Vault unlocked · {deadline(access.expiresAt)}</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    lockAccess(access.token)
                    setOpen(false)
                  }}
                >
                  Lock now
                </Button>
              </>
            ) : (
              <>
                <p>Verify to view the original. AI still reads only redacted text.</p>
                <Vault onGranted={() => setOpen(false)} />
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}

export default definePlugin([
  ...([{}, { manual: true }, { reveal: true }] as const).map(({ reveal = false, manual = false }: { reveal?: boolean; manual?: boolean }) => ({
    slot: 'file.toolbar',
    surface: 'button',
    width: 28,
    order: reveal ? 102 : manual ? 101 : 100,
    title: reveal ? "Decrypt selection" : manual ? "Encrypt selected text" : "Redact selection",
    id: reveal ? 'privacy.decrypt' : manual ? 'privacy.encryptSelection' : 'privacy.encrypt',
    condition: {
      kind: 'text',
      editing: true,
      'item.readOnly': false,
      'item.ext': [
        '.md',
        '.mdx',
        '.txt',
        '.markdown',
        '.csv',
        '.tsv',
        '.tsx',
        '.jsx',
        '.json',
        '.log',
      ],
    },
    view: (props: React.ComponentProps<typeof SelectionTool>) => (
      <SelectionTool {...props} reveal={reveal} manual={manual} />
    ),
  })),
  ...['project','folder','file'].map(kind=>({
    slot: kind+'.menu',
    id: 'privacy.resource-'+kind,
    title: 'Privacy',
    command: 'privacy.resource',
    requiresWrite: true,
    requiresProvider: { contract: 'privacy.open-project', version: 1 },
    requiresResourceContract: { contract: 'privacy.resource', version: 1 },
  })),
  {
    slot: 'file.menu',
    id: 'privacy.protect',
    excludesResourceContract: { contract: 'privacy.resource', version: 1 },
    title: "Privacy",
    condition: { 'item.blocked': false },
    actions: [
      {
        title: "Encrypt file",
        command: 'privacy.protect',
        condition: { 'item.guarded': false, 'item.readOnly': false },
      },
      {
        title: "Decrypt file",
        command: 'privacy.decrypt',
        condition: { 'item.guarded': true, readonly: false },
      },
      {
        title: "Redact fields",
        command: 'privacy.fields',
        condition: {
          'item.readOnly': false,
          'item.ext': [
            '.md',
            '.mdx',
            '.txt',
            '.markdown',
            '.csv',
            '.tsv',
            '.tsx',
            '.jsx',
            '.json',
            '.log',
          ],
        },
      },
    ],
  },
  {
    slot: 'file.afterRead',
    id: 'privacy.restore',
    condition: { reveal: true },
    view: RevealFields,
  },
  {
    slot: 'file.afterRead',
    id: 'privacy.guard',
    order: -100,
    condition: { 'item.guarded': true },
    view: Protected,
  },
  { slot: 'settings.content', id: 'privacy', surface: 'settings', view: Preferences },
  {
    slot: 'dashboard.widgets',
    id: 'privacy.status',
    title: "Privacy protection",
    span: 6,
    order: 50,
    view: Status,
  },
  { slot: 'layout.actions', surface: 'button', id: 'privacy', view: Entry },
  {
    slot: 'layout.overlay',
    surface: 'overlay',
    id: 'privacy',
    command: 'privacy.open',
    view: PrivacyOverlay,
  },
])
