import React, { useEffect, useState } from 'react'
import {
  aiInstructions,
  resourceCommands,
  Slot,
  copyText,
  parseStudioUri,
  resourceAddress,
  toFileUri,
  useResources,
  useStudio,
  type Item,
  type ResourceNode,
} from '@studio/sdk/react'
import {
  ResourceProperties,
  FileIcon,
  MoreMenu,
  resourceCopyActions,
  menuGroups,
  InlineMessage,
  Button,
  IconButton,
  Modal,
  LoadingState,
  ErrorState,
  useLabels,
} from '@studio/ui'
import { GlyphChevronRight as ChevronRight, GlyphCopy as Copy, GlyphSparkles as Sparkles } from '@studio/ui'

type Props = {
  target: { project: string } | { uri: string }
  depth: number
  select: (item: Item) => void
  ancestors?: string[]
  project?: Item
  projectLeaves?: boolean
}

export function HostedTree({ target, depth, select, project, projectLeaves, ancestors = [] }: Props) {
  const t = useLabels()
  const { list, call } = useResources()
  const studio = useStudio()
  const [properties, inspect] = useState<Item>()
  const [preview, show] = useState<{ title: string; text: string }>()
  const [items, setItems] = useState<ResourceNode[]>([])
  const [expanded, toggle] = useState<string[]>([])
  const [cursor, advance] = useState<string>()
  const [next, setNext] = useState<string>()
  const [error, fail] = useState('')
  const [attempt, retry] = useState(0)
  const [busy, loading] = useState(true)
  const key = 'uri' in target ? target.uri : ''
  const cycle = ancestors.length >= 32 || ancestors.includes(key)
  useEffect(() => {
    if (cycle) return
    const controller = new AbortController()
    const signal = controller.signal
    loading(true)
    fail('')
    void list(target, cursor, signal)
      .then((page) => {
        if (signal.aborted) return
        if (
          (page.nextCursor && page.nextCursor === cursor) ||
          items.length + page.items.length > 5000 ||
          page.items.some((row) => items.some((item) => row.id === item.id))
        )
          throw Error('INVALID_PAGE')
        setItems([...items, ...page.items])
        setNext(page.nextCursor)
      })
      .catch((e) => {
        if (!signal.aborted) fail(e.message)
      })
      .finally(() => {
        if (!signal.aborted) loading(false)
      })
    return () => controller.abort()
  }, [cursor, attempt, cycle])
  async function open(item: ResourceNode) {
    try {
      // Opt-in project folders navigate inside their owning tab. The view must
      // still resolve every path through its own filtered file service.
      if (project && (item.expandable || (projectLeaves && parseStudioUri(item.uri).protocol === project.projectType?.split(':')[0]))) {
        const address = resourceAddress(project, studio.root)
        if (!address?.absolute) throw Error('INVALID_URI')
        const prefix = [address.uri, toFileUri(address.absolute)].find(base => item.uri.startsWith(base + '/'))
        if (!prefix) throw Error('INVALID_URI')
        const fragment = item.uri.slice(prefix.length + 1).split('/').map(part => {
          const value = decodeURIComponent(part)
          if (!value || value === '.' || value === '..' || /[\\/\x00-\x1f]/.test(value)) throw Error('INVALID_URI')
          return value
        }).join('/')
        if (fragment.length > 512) throw Error('INVALID_URI')
        select({ ...project, fragment })
        return
      }
      if (['resource','file'].includes(parseStudioUri(item.uri).protocol)) {
        const local = (await call('stat', item.uri)) as Item
        select(local)
      } else {
        const result = (await call('open', item.uri)) as { preview?: boolean } | null
        if (result?.preview === true) {
          const content = (await call('read', item.uri)) as { text: string }
          show({ title: item.label, text: content.text })
        }
      }
    } catch (e) {
      studio.notice((e as Error).message, 'error')
    }
  }
  if (cycle)
    return (
      <InlineMessage as="div" kind="alert">
        CYCLE_LIMIT
      </InlineMessage>
    )
  return (
    <div role="group" aria-busy={busy}>
      {properties && (
        <ResourceProperties item={properties} close={() => inspect(undefined)}>
          <Slot name="resource.properties" item={properties} />
        </ResourceProperties>
      )}
      {preview && (
        <Modal
          title={preview.title}
          open
          onOpenChange={(open) => {
            if (!open) show(undefined)
          }}
        >
          <pre className="whitespace-pre-wrap wrap-anywhere overflow-auto">{preview.text}</pre>
        </Modal>
      )}
      {items.map((item) => {
        const node: Item = { name: item.label, path: item.uri, dir: item.expandable, ext: '' }
        const actions = menuGroups(
          item.openable ? [{ title: 'Open', run: () => void open(item) }] : [],
          resourceCopyActions(node, studio.root, (value) =>
            copyText(value).catch((e) => studio.notice(e.message, 'error')),
          ),
          resourceCommands(studio, node, 'resource'),
          [{ title: 'Properties', run: () => inspect(node) }],
        )
        const shown = expanded.includes(item.id)
        const flip = () =>
          toggle((ids) => (shown ? ids.filter((id) => id !== item.id) : [...ids, item.id]))
        return (
          <React.Fragment key={item.id}>
            <div
              role="treeitem"
              aria-label={item.label}
              aria-level={depth + 1}
              aria-expanded={item.expandable ? shown : undefined}
              className="tree-row"
              style={{ paddingLeft: depth * 13 + 3 }}
            >
              {item.expandable ? (
                <IconButton
                  label={t(shown ? 'Collapse ' : 'Expand ') + item.label}
                  className="twist"
                  onClick={flip}
                >
                  <ChevronRight size={14} className={shown ? 'rotate-90' : ''} />
                </IconButton>
              ) : (
                <span className="w-5 shrink-0" />
              )}
              <MoreMenu
                context
                items={actions}
                trigger={
                  <Button
                    variant="unstyled"
                    className="tree-name"
                    tooltip={item.label}
                    onClick={() => (item.openable ? void open(item) : item.expandable && flip())}
                    onKeyDown={(event) => {
                      if (item.expandable && event.key === (shown ? 'ArrowLeft' : 'ArrowRight'))
                        flip()
                    }}
                  >
                    {project && <FileIcon item={node} open={shown} size={16} />}
                    <span className="truncate">{project && ancestors.length < 2 && !key.startsWith('studio://file/') ? t(item.label) : item.label}</span>
                  </Button>
                }
              />
              <IconButton
                label={t('Copy Studio address')}
                onClick={() =>
                  void copyText(item.uri).catch((e) => studio.notice(e.message, 'error'))
                }
              >
                <Copy size={13} />
              </IconButton>
              <IconButton
                label={t('Copy AI instructions')}
                onClick={() =>
                  void copyText(aiInstructions(item.uri)).catch((e) =>
                    studio.notice(e.message, 'error'),
                  )
                }
              >
                <Sparkles size={13} />
              </IconButton>
            </div>
            {shown && (
              <HostedTree
                target={{ uri: item.uri }}
                project={project}
                projectLeaves={projectLeaves}
                depth={depth + 1}
                select={select}
                ancestors={[...ancestors, key]}
              />
            )}
          </React.Fragment>
        )
      })}
      {error ? (
        <ErrorState compact action={
          <Button variant="outline" onClick={() => retry((n) => n + 1)}>{t('Retry')}</Button>
        }>
          {error}
        </ErrorState>
      ) : busy ? (
        <LoadingState compact>{t('Loading…')}</LoadingState>
      ) : next ? (
        <Button variant="outline" onClick={() => advance(next)}>{t('Load more')}</Button>
      ) : null}
    </div>
  )
}
