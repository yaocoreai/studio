import { SettingsPageHeader } from './settings-header'
import { viewerSummary } from '@studio/sdk/react'
import { useState } from 'react'
import { GlyphFileText as FileText, GlyphFolder as Folder, GlyphFolderKanban as FolderKanban } from '@studio/ui'
import {
  resourceKind,
  useStudio,
  useTranslation,
  useSlotMappings,
  type SlotChoice,
} from '@studio/sdk/react'
import { EmptyState, ActionTooltip, Input, SelectField, useLabels, Button } from '@studio/ui'
const value = (r: Partial<SlotChoice>) => JSON.stringify([r.owner, r.id])
export function TypeMappings({ initial, initialKind, description }: { initial: string; initialKind: string; description: string }) {
  const { rows, set } = useSlotMappings(),
    t = useLabels()
  const [search, query] = useState(initial),
    [mode, filter] = useState('all')
  const title = t('Type mappings'),
    auto = t('System default'),
    missing = t('Unavailable')
  const studio = useStudio()
  const translate = useTranslation()
  const [kind, chooseKind] = useState(initialKind)
  const kinds = {
    file: t('File'),
    project: t('Project folder'),
    directory: t('Folder'),
    other: t('Other'),
  }
  const operation = (slot: string) =>
    slot === 'resource.types'
      ? translate("Resource creation")
      : slot === 'resource.converters'
        ? translate("Resource conversion")
        : slot === 'resource.views'
          ? t('Resource viewer')
          : slot
  const visible = rows
    .map((r) => {
      const kind: keyof typeof kinds =
        ['resource.views', 'resource.types', 'resource.converters'].includes(r.slot) &&
        typeof r.ctx.item?.dir === 'boolean'
          ? resourceKind(studio, r.ctx.item)
          : 'other'
      const type = r.type === '*' && r.slot === 'resource.views'
        ? translate(r.ctx.item.dir ? 'All folders' : 'All files')
        : r.type
      return { ...r, type, kind }
    })
    .filter((r) => {
      if (kind !== 'all' && kind !== r.kind) return false
      if (mode === 'default' && r.saved) return false
      if (
        mode === 'conflict' &&
        !r.diagnostics.includes('multiplePrimary')
      )
        return false
      if (
        (mode === 'multi' && r.choices.length < 2) ||
        (mode === 'custom' && !r.saved) ||
        (mode === 'missing' && (r.saved ? !!r.preferred : !!r.choices.length))
      )
        return false
      return [
        r.type,
        kinds[r.kind],
        r.slot,
        operation(r.slot),
        ...r.owners,
        ...[...r.owners].map((id) =>
          translate(studio.catalog?.find((p) => p.id === id)?.title || id),
        ),
        ...r.choices.flatMap((c) => [c.title, c.id, c.projectType]),
      ]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    })
  return (
    <div role="region" aria-label={title} className="w-full min-w-0 space-y-2">
      <SettingsPageHeader title={title} count={visible.length} description={description} />
      <div className="flex flex-wrap gap-2">
        <Input
          className="min-w-32 flex-1"
          placeholder={t('Search types or plugins')}
          value={search}
          onChange={(e) => query(e.target.value)}
        />
        <SelectField
          label={t('Resource kind')}
          value={kind}
          onValueChange={chooseKind}
          items={[
            { value: 'all', label: t('All types') },
            ...Object.entries(kinds)
              .filter(([id]) => id !== 'other' || rows.some((r) => r.slot !== 'resource.views'))
              .map(([value, label]) => ({ value, label })),
          ]}
        />
        <SelectField
          label={t('Mapping status')}
          items={[
            { value: 'all', label: t('All statuses') },
            { value: 'default', label: auto },
            { value: 'conflict', label: t('Multiple primary choices') },
            { value: 'multi', label: t('Multiple choices') },
            { value: 'custom', label: t('Customized') },
            { value: 'missing', label: missing },
          ]}
          value={mode}
          onValueChange={filter}
        />
      </div>
      <div className="divide-y rounded-md border">
        {!visible.length && <EmptyState compact>{t('No matching settings')}</EmptyState>}
        {visible.map((r) => {
          const Icon =
            r.kind === 'project' ? FolderKanban : r.kind === 'directory' ? Folder : FileText
          const stale = r.saved && !r.preferred
          const fallback = r.automatic?.title || r.automatic?.id || missing
          const owners = [...r.owners].map((id) => {
            const plugin = studio.catalog?.find((p) => p.id === id)
            return plugin?.title ? translate(plugin.title) : id
          })
          return (
            <div key={r.token} className="flex items-center flex-wrap gap-2 p-2">
              <Icon size={17} aria-hidden className="shrink-0 text-muted-foreground" />
              <ActionTooltip label={r.slot + ' · ' + [...r.owners].join(', ')}>
                <div
                  className="min-w-24 flex-1 break-all"
               >
                  <b>{r.type}</b>
                  <div className="text-xs text-muted-foreground">
                    {r.slot === 'resource.converters' && translate("Resource conversion") + ' · '}
                    {r.slot === 'resource.types' && translate("Resource creation") + ' · '}
                    {kinds[r.kind]} · {owners.join(', ')}
                    <div>
                      {['resource.types', 'resource.converters'].includes(r.slot) && !r.preferred
                        ? r.automatic
                          ? auto
                          : missing
                        : r.preferred
                          ? t('User default')
                          : r.reason === 'editor'
                            ? t('Text editor')
                            : r.reason === 'fallback'
                              ? t('Fallback viewer')
                              : r.reason === 'unavailable'
                                ? missing
                                : t('Primary viewer')}
                      {r.diagnostics.includes('multiplePrimary') &&
                        ' · ' + t('Multiple primary choices')}
                    </div>
                  </div>
                  {stale && (
                    <small>
                      {missing} · {r.saved.owner} → {fallback}
                    </small>
                  )}
                </div>
              </ActionTooltip>
              <div className="max-w-full min-w-0">
                <SelectField
                  label={[r.type, kinds[r.kind], operation(r.slot)].join(' · ')}
                  value={r.saved ? value(r.saved) : 'auto'}
                  onValueChange={(v) => {
                    const c = r.choices.find((c) => value(c) === v)
                    set(r.token, c ? { owner: c.owner, id: c.id } : undefined)
                  }}
                  items={[
                    { value: 'auto', label: auto + ' · ' + fallback },
                    ...(stale
                      ? [
                          {
                            value: value(r.saved),
                            label: missing + ' · ' + r.saved.owner,
                            disabled: true,
                          },
                        ]
                      : []),
                    ...r.choices.map((c) => ({
                      value: value(c),
                      label: [c.title || c.id, c.owner, viewerSummary(c)]
                        .filter(Boolean)
                        .join(' · '),
                    })),
                  ]}
                />
              </div>
              {r.saved && <Button variant="outline" onClick={() => set(r.token)}>{t('Reset')}</Button>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
