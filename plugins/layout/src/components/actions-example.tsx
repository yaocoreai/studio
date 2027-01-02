import { useStudio } from '@studio/sdk/react'
import { useState } from 'react'
import { Button, ConfirmDialog, EmptyState, Input, useLabels } from '@studio/ui'

export default function ActionsExample() {
  const t = useLabels()
  const [saved, save] = useState('Atlas')
  const [draft, edit] = useState(saved)
  const [confirming, confirm] = useState(false)
  const { notice } = useStudio()
  if (!saved) return (
    <EmptyState compact action={<Button variant="outline" onClick={() => {
      save('Atlas')
      edit('Atlas')
    }}>{t('Reset')}</Button>}>{t('No data')}</EmptyState>
  )
  return (
    <div className="grid w-full min-w-0 gap-3">
      <Input aria-label={t('Name')} value={draft} onChange={e => {
        edit(e.target.value)
      }} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={!draft.trim() || draft === saved} onClick={() => {
          save(draft.trim())
          edit(draft.trim())
          notice(t('Saved'), 'success')
        }}>{t('Save')}</Button>
        <Button variant="outline" disabled={draft === saved} onClick={() => edit(saved)}>{t('Reset')}</Button>
        <Button className="ml-auto" variant="danger" onClick={() => confirm(true)}>{t('Delete')}</Button>
      </div>
      {confirming && (
        <ConfirmDialog title={t('Delete sample?')} confirm={t('Delete')} destructive
          onCancel={() => confirm(false)} onConfirm={() => {
            confirm(false)
            save('')
          }}>
          {saved} · {t('Changes affect only this preview.')}
        </ConfirmDialog>
      )}
    </div>
  )
}
