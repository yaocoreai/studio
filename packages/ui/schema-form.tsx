import {
  DateField,
  Checkbox,
  RadioGroup,
  Field,
  Input,
  Textarea,
  SelectField,
  Button,
  Switch,
} from './index'
import { useTranslation } from '@studio/sdk/react'
import { fieldState, formValues } from '../contracts/forms.mjs'
import type { ReactNode } from 'react'
type Values = Record<string, any>
/**
 * Render a controlled declarative form. Validate submitted values on the server.
 * @example
 * <SchemaForm schema={{type:'object',properties:{title:{type:'string'}}}} value={data} onChange={setData}/>
 */
export function SchemaForm({
  schema,
  uiSchema = {},
  value,
  onChange,
  name = '',
  widgets = {},
}: {
  schema: Values
  uiSchema?: Values
  value: Values
  onChange: (v: Values) => void
  name?: string
  widgets?: Record<string, (v: any, set: (v: any) => void) => ReactNode>
}) {
  const t = useTranslation()
  const data = formValues(schema, uiSchema, value, name, false)
  return (
    <div
      style={{
        display: 'grid',
        gap: 16,
        gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,164px),1fr))',
      }}
    >
      {Object.keys(schema.properties).map((k) => {
        const p = schema.properties[k],
          ui = uiSchema[k] || {},
          state = fieldState(ui, { ...data, ...value })
        if (!state.visible) return null
        const label = t(p.title || k),
          v = data[k],
          set = (x: any) => {
            const next = { ...value, [k]: x }
            const all = { ...data, ...next }
            for (const field of Object.keys(next)) {
              const state = fieldState(uiSchema[field] || {}, all)
              if (state.disabled || !state.visible) delete next[field]
            }
            onChange(next)
          },
          list = p.enum as any[] | undefined
        const input =
          list && ui.widget === 'radio' ? (
            <RadioGroup
              label={label}
              options={list.map((x, i) => ({
                value: String(i),
                label: t(ui.labels?.[i] || String(x)),
              }))}
              value={String(list.indexOf(v))}
              onChange={(i) => set(list[Number(i)])}
            />
          ) : list ? (
            ui.widget === 'cards' ? (
              <div className="flex flex-wrap gap-2">
                {list.map((x, i) => (
                  <Button
                    key={String(x)}
                    className="flex-1"
                    type="button"
                    aria-label={t(ui.labels?.[i] || String(x))}
                    variant={x === v ? 'primary' : 'outline'}
                    aria-pressed={v === x}
                    onClick={() => set(x)}
                  >
                    {t(ui.labels?.[i] || String(x))}
                  </Button>
                ))}
              </div>
            ) : (
              <SelectField
                className="w-full"
                label={label}
                items={list.map((x, i) => ({
                  value: String(i),
                  label: t(ui.labels?.[i] || String(x)),
                }))}
                value={v === undefined ? '' : String(list.indexOf(v))}
                onValueChange={(i) => set(list[Number(i)])}
              />
            )
          ) : p.type === 'boolean' && ui.widget === 'checkbox' ? (
            <Checkbox label={label} checked={!!v} onCheckedChange={(v) => set(v === true)} />
          ) : p.type === 'boolean' ? (
            <Switch label={label} value={!!v} onChange={set} />
          ) : p.type === 'object' ? (
            <SchemaForm
              schema={p}
              uiSchema={ui.fields}
              name={name}
              widgets={widgets}
              value={v || {}}
              onChange={set}
            />
          ) : p.type === 'array' ? (
            <Input
              placeholder={ui.placeholder && t(ui.placeholder)}
              value={(v || []).join(',')}
              onChange={(e) => set(e.target.value ? e.target.value.split(',') : [])}
            />
          ) : Object.hasOwn(widgets, ui.widget) ? (
            widgets[ui.widget](v, set)
          ) : ui.widget === 'date' ? (
            <DateField type="date" label={label} value={v || ''} onChange={set} />
          ) : ['textarea', 'markdown'].includes(ui.widget) ? (
            <Textarea
              className="min-h-20 resize-y"
              value={v ?? ''}
              onChange={(e) => set(e.target.value)}
            />
          ) : (
            <Input
              type={
                p.type !== 'string'
                  ? 'number'
                  : ['date', 'color'].includes(ui.widget)
                    ? ui.widget
                    : 'text'
              }
              value={v ?? ''}
              maxLength={p.maxLength}
              min={p.minimum}
              max={p.maximum}
              placeholder={ui.placeholder && t(ui.placeholder)}
              onChange={(e) =>
                set(
                  p.type === 'string'
                    ? e.target.value
                    : e.target.value === ''
                      ? undefined
                      : e.target.valueAsNumber,
                )
              }
            />
          )
        return (
          <fieldset
            key={k}
            disabled={state.disabled}
            style={{
              border: 0,
              padding: 0,
              margin: 0,
              minWidth: 0,
              gridColumn: ui.span === 1 ? 'auto' : '1/-1',
            }}
          >
            {p.type === 'boolean' && ui.widget === 'checkbox' && !list ? (
              <div className="ui-field">
                {input}
                {p.description && <small>{t(p.description)}</small>}
              </div>
            ) : (
              <Field
                group={
                  !!list ||
                  p.type === 'object' ||
                  ui.widget === 'date' ||
                  Object.hasOwn(widgets, ui.widget)
                }
                label={label + (state.required || schema.required?.includes(k) ? ' *' : '')}
                help={p.description && t(p.description)}
              >
                {input}
              </Field>
            )}
          </fieldset>
        )
      })}
    </div>
  )
}
