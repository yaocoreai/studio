import { GlyphChevronDown as ChevronDown } from './glyphs'
import {
  useExtensionActions,
  viewerSummary,
  resourceKind,
  resolveViewer,
  requestViewer,
  useStudio,
  type Item,
} from '@studio/sdk/react'
import { Button, MoreMenu, useLabels } from './index'

/**
 * Optional control for custom plugins. Switch views temporarily and manage defaults in General → Type mappings.
 * @example
 * return <Toolbar><ViewerSwitcher item={item} /></Toolbar>
 */
export function ViewerSwitcher({
  item,
  onChoose = requestViewer,
  settingsAction,
}: {
  item: Item
  settingsAction?: string | { contract: string; version: number }
  onChoose?: (owner: string, id: string) => void
}) {
  const actions = useExtensionActions()
  const s = useStudio(),
    t = useLabels()
  const { choices, current, label: viewerLabel } = resolveViewer(s, item)
  if (choices.length < 2 || !current || !item.viewer) return null
  const label = t('Open with')
  const target = settingsAction ?? (s.shellOwner ? s.shellOwner + '.open-settings' : undefined)
  return (
    <MoreMenu
      trigger={
        <Button title={label} aria-label={label} className="shrink-0">
          <span className="truncate max-w-28">{current.title || current.id}</span>
          <ChevronDown size={14} />
        </Button>
      }
      items={[
        ...choices.map((row) => ({
          title:
            (row.id === current.id && row.owner === current.owner ? '✓ ' : '') +
            [viewerLabel(row), viewerSummary(row)].filter(Boolean).join(' · '),
          disabled: row.id === current.id && row.owner === current.owner,
          run: () => onChoose(row.owner, row.id),
        })),
        ...(target ? [{
          title: t('Manage defaults'),
          run: () =>
            actions
              .run(target, {
                type: item.ext,
                resourceKind: resourceKind(s, item),
              })
              .catch(() => s.notice(t('Unavailable'), 'warning')),
        }] : []),
      ]}
    />
  )
}
