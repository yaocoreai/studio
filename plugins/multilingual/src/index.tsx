import { useEffect, useRef, useState } from 'react'
import { GlyphLanguages as Languages, GlyphPlus as Plus } from '@studio/ui'
import {
  definePlugin,
  useTranslation,
  useData,
  useStudio,
  watchFiles,
  type Item,
} from '@studio/sdk/react'
import {
  DialogForm,
  IconButton,
  Input,
  EmptyState,
  ErrorState,
  LoadingState,
  SelectField,
} from '@studio/ui'
import { ResourceView, resolveViewer, useExtensionActions } from '@studio/sdk/react'
import { mxEntries } from './mx-entry'

function Multilingual({ item }: { item: Item }) {
  const s = useStudio()
  const [generation, refresh] = useState(0)
  const t = useTranslation()
  const [name, setName] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [failure, fail] = useState('')
  const instanceId = useRef(crypto.randomUUID()).current
  const actions = useExtensionActions()
  const key = 'multilingual.languages'
  const preferences = s.state[key] ?? {}
  function remember(value: string) {
    const next = { ...preferences }
    if (value) next[item.path] = value
    else delete next[item.path]
    s.set(key, next)
  }
  useEffect(
    () =>
      watchFiles(
        (events) => {
          // In-place encryption and decryption also change version availability.
          if (events.some((e) => e.type !== 'change' || /\.mdx?$/i.test(e.path)))
            refresh((n) => n + 1)
        },
        { subtrees: [item.path] },
      ),
    [item.path],
  )
  const { data, error } = useData<Item[]>(
    (signal) => s.api('list', { path: item.path }, signal),
    [item.path, generation],
  )
  // Only pin this viewer's draft. A second window may be editing a sibling.
  const displayed = useRef<Item | undefined>(undefined)
  const previous = displayed.current
  const preferred =
    previous && s.state['dirty:' + previous.path] ? previous.name : preferences[item.path]
  const { rows, current, versions } = mxEntries(data ?? [], s.config.language || '', preferred)
  const file = current?.file
  useEffect(() => {
    displayed.current = file
  }, [file])
  if (error) return <ErrorState>{error}</ErrorState>
  if (!data) return <LoadingState>Reading…</LoadingState>
  const dirty = file && !!s.state['dirty:' + file.path]
  const writable =
    !s.readonly && !item.readOnly && !item.guarded && !item.blocked && !item.sourceBlob
  async function create() {
    if (!writable || busy || dirty || name === undefined) return
    const filename = name.trim()
    const path = item.path + '/' + filename
    const candidate = mxEntries(
      [
        {
          name: filename,
          path,
          dir: false,
          ext: filename.slice(filename.lastIndexOf('.')),
        },
      ],
      '',
    ).current
    if (!candidate || versions.some((row) => row.tag.name === candidate.tag.name)) {
      fail(t('Invalid filename'))
      return
    }
    setBusy(true)
    try {
      await s.api('save', { path, text: '# ' + candidate.tag.name + '\n' })
      setName(undefined)
      remember(filename)
      refresh((n) => n + 1)
    } catch (error) {
      fail((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const automatic = t('Use interface language')
  const options = [
    {
      value: 'auto',
      label: automatic + (!preferences[item.path] && current ? ' · ' + current.tag.name : ''),
    },
    ...rows.map(({ file, tag }) => {
      const native = new Intl.DisplayNames([tag.name], { type: 'language' }).of(tag.name)
      return {
        value: file.name,
        label: native && native !== tag.name ? native + ' · ' + tag.name : tag.name,
      }
    }),
    ...(writable ? [{ value: 'add', label: t('Add language version') }] : []),
    { value: 'source', label: t('Open source file') },
    { value: 'reveal', label: t('Reveal in tree') },
  ]
  const selector = {
    label: t('Language'),
    options,
    value: preferences[item.path] === file?.name && file ? file.name : 'auto',
  }
  const select = (value: string) => {
    if (value === 'add' && writable) {
      fail('')
      setName('')
      return
    }
    if ((value === 'source' || value === 'reveal') && file) {
      void actions
        .run(
          value === 'source'
            ? 'explorer.open-resource'
            : { contract: 'resource.reveal', version: 1 },
          { path: file.path },
        )
        .catch((e) => s.notice(e.message, 'error'))
    } else if (value === 'auto' || rows.some((row) => row.file.name === value))
      remember(value === 'auto' ? '' : value)
  }
  const inline = file && resolveViewer(s, file).current?.inlineToolbar
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {!inline && (
        <div className="bar">
          {file ? (
            <SelectField
              label={selector.label}
              items={options}
              value={selector.value}
              disabled={!!dirty}
              onValueChange={select}
            />
          ) : (
            writable && (
              <IconButton label="Add language version" onClick={() => select('add')}>
                <Plus />
              </IconButton>
            )
          )}
        </div>
      )}
      {name !== undefined && (
        <DialogForm
          title="Add language version"
          confirm="Create"
          busy={busy}
          error={failure}
          onCancel={() => setName(undefined)}
          onSubmit={create}
        >
          <Input
            required
            data-autofocus=""
            aria-label={t('File name')}
            placeholder="zh-CN.md"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </DialogForm>
      )}
      {file ? (
        <ResourceView
          key={file.path}
          container={item}
          item={{
            ...file,
            readOnly: !!(item.readOnly || file.readOnly),
            toolbarInsets: item.toolbarInsets,
            fragment: item.fragment,
            navigationId: item.navigationId,
          }}
          presentation={{
            resource: item.path,
            title: item.name,
            instanceId,
            mode: item.toolbarInsets ? 'embed' : 'page',
            selector,
          }}
          onSelectOption={select}
        >
          <EmptyState title={file.name}>No available extension</EmptyState>
        </ResourceView>
      ) : (
        <EmptyState>{versions.length ? t('Encrypted') : t('Empty folder')}</EmptyState>
      )}
    </div>
  )
}

const match = { dir: true, extensions: ['.mx'] }
const templatesByLanguage = Object.fromEntries(
  ['en', 'zh-CN', 'de', 'ja', 'ko'].map((language) => [
    language,
    { [language + '.md']: '# ' + language + '\n' },
  ]),
)
const template = templatesByLanguage.en
export default definePlugin([
  {
    slot: 'project.types',
    id: 'mx',
    search: { files: ['.md', '.mdx'] },
    match,
    presentation: 'package',
    template,
    templatesByLanguage,
    resourceCapabilities: {
      'privacy.resource': {
        version: 1,
        options: {
          allowInParent: true,
          rules: [
            {
              extensions: ['.md', '.mdx'],
              operations: ['redact', 'encrypt', 'decrypt'],
            },
          ],
        },
      },
    },
  },
  {
    slot: 'project.templates',
    id: 'mx',
    title: 'Multilingual document',
    suffix: '.mx',
  },
  {
    slot: 'project.icon',
    id: 'mx',
    match,
    surface: 'glyph',
    glyph: 'Languages',
    view: ({ size }: any) => <Languages size={size} />,
  },
  {
    slot: 'resource.types',
    id: 'mx',
    match,
    title: 'Multilingual document',
    create: { schema: { type: 'object', properties: {} }, template },
  },
  {
    slot: 'resource.views',
    id: 'mx',
    match,
    projectType: 'multilingual:mx',
    role: 'primary',
    inlineToolbar: true,
    viewerCapabilities: { preview: true, edit: true, embed: true },
    title: 'Multilingual document',
    view: Multilingual,
  },
])
