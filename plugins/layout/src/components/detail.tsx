import { createContext, useContext, type ReactNode } from 'react'
import { useStudio, useData } from '@studio/sdk/react'
import { ErrorState, LoadingState, useLabels } from '@studio/ui'
import Table from './table-example'
import Form from './form-example'
import Data from './data-example'
import tableSource from './table-example' with { type: 'text' }
import formSource from './form-example' with { type: 'text' }
import dataSource from './data-example' with { type: 'text' }
import TableDoc from './table.mdx'
import TableZh from './table-zh.mdx'
import FormDoc from './form.mdx'
import FormZh from './form-zh.mdx'
import DataDoc from './data.mdx'
import DataZh from './data-zh.mdx'
import settingsSource from './settings-example' with { type: 'text' }
import resultsSource from './results-example' with { type: 'text' }
import actionsSource from './actions-example' with { type: 'text' }
import Generic from './component.mdx'

const PreviewContext = createContext<ReactNode>(null)
function Preview() {
  return <>{useContext(PreviewContext)}</>
}
const guides = {
  SettingsExample: {
    code: settingsSource,
    hint: 'Toggle line wrapping and narrow the preview. Keep the description with its setting.',
    types: ['PreferenceGroup', 'PreferenceRow', 'PreferenceSwitch', 'Disclosure', 'Button'],
  },
  ResultsExample: {
    code: resultsSource,
    hint: 'Search for Z, clear the search, then simulate an error and retry. The timer runs locally.',
    types: ['Input', 'Disclosure', 'LoadingState', 'ErrorState', 'EmptyState', 'ViewState'],
  },
  ActionsExample: {
    code: actionsSource,
    hint: 'Rename the sample, save it, then try cancelling deletion. Only this example changes.',
    types: ['Button', 'Input', 'InlineMessage', 'ConfirmDialog'],
  },
  AppTable: {
    docs: [TableDoc, TableZh],
    code: tableSource,
    extra: <Table tree />,
    types: [
      'AppTableProps',
      'AppTableColumnDef',
      'AppTableTreeOptions',
      'AppTableExpandableOptions',
      'AppTableColumnHeader',
      'AppDataViewOptionsProps',
    ],
  },
  AppForm: {
    docs: [FormDoc, FormZh],
    code: formSource,
    extra: <Form groups />,
    types: [
      'AppFormProps',
      'FormFieldSchema',
      'FormFieldSchemaBase',
      'FormValueFieldSchema',
      'AppFormLayout',
      'AppFormAction',
      'FormControlRegistry',
    ],
  },
  AppDataView: {
    docs: [DataDoc, DataZh],
    code: dataSource,
    extra: <Data cursor />,
    types: [
      'AppDataViewProps',
      'AppDataFilterFormProps',
      'AppDataToolbarProps',
      'AppDataPaginationProps',
      'AppDataCursorPaginationProps',
      'useAppDataBatch',
    ],
  },
}
type Entry = {
  name: string
  description: string
  signature: string
  fields?: string[]
  example?: string
  typeOnly: boolean
}
export default function Detail({ api, children }: { api: string; children: ReactNode }) {
  const s = useStudio(),
    t = useLabels()
  const { data, error } = useData<{ ui: Entry[] }>((signal) => s.api('reference', {}, signal), [s.build])
  const guide = Object.hasOwn(guides, api) ? guides[api as keyof typeof guides] : undefined
  const Doc = guide && 'docs' in guide ? guide.docs[s.config.language === 'zh-CN' ? 1 : 0] : Generic
  const entries = [api, ...(guide?.types ?? [])].flatMap(
    (name) => data?.ui.filter((entry) => entry.name === name) ?? [],
  )
  const primary = entries.find((entry) => entry.name === api)
  const code = guide ? String(guide.code) : primary?.example
  const blocks = {
    Preview,
    Introduction: () => guide && 'hint' in guide
      ? <p>{t(guide.hint)}</p>
      : primary?.description ? <p>{t(primary.description)}</p> : null,
    Additional: () => <div className="gallery-card rounded-xl border p-4">{guide && 'extra' in guide && guide.extra}</div>,
    Source: () =>
      code ? (
        <>
          <h2>{t('Example code')}</h2>
          <pre>
            <code>{code}</code>
          </pre>
        </>
      ) : null,
    Api: () => (
      <>
        {error ? (
          <ErrorState compact>{String(error)}</ErrorState>
        ) : !data ? (
          <LoadingState compact>{t('Loading')}</LoadingState>
        ) : entries.length ? (
          <>
            <h2>API</h2>
            {entries.map((entry) => (
              <section key={entry.name}>
                <h3>{entry.name}</h3>
                <pre>
                  <code>
                    {'import { ' +
                      (entry.typeOnly ? 'type ' : '') +
                      entry.name +
                      ' } from "@studio/ui"\n\n' +
                      [entry.signature, ...(entry.fields ?? [])].join('\n')}
                  </code>
                </pre>
              </section>
            ))}
          </>
        ) : null}
      </>
    ),
  }
  return (
    <article className="component-doc">
      <PreviewContext.Provider value={children}>
        <Doc components={blocks} />
      </PreviewContext.Provider>
    </article>
  )
}
