import { Slot, useStudio, useTranslation } from '@studio/sdk/react'
import { AppearanceSettings, Input, PreferenceRow, SelectField, Switch } from './index'

/** Mount declarative fields, sections and actions without the default workbench. */
export function SettingsPanel({
  category,
  children,
}: {
  category: string
  children?: React.ReactNode
}) {
  const s = useStudio()
  return (
    <>
      {category === 'appearance' && (
        <Slot name="settings.appearance" first>
          <AppearanceSettings />
        </Slot>
      )}
      <Slot name="settings.sections" category={category} />
      {s.registry
        .get('settings.fields')
        .filter((row) => row.category === category)
        .map((row) => (
          <PreferenceRow key={row.owner + ':' + row.id} label={row.title || ''}>
            <SettingControl field={row} />
          </PreferenceRow>
        ))}
      {children}
      <Slot name="settings.actions" category={category} />
    </>
  )
}

export function SettingControl({ field }: { field: any }) {
  const s = useStudio()
  const t = useTranslation()
  const value = s.config[field.id] ?? field.default
  const set = (next: any) => s.configure(field.id, next)
  if (field.options)
    return (
      <SelectField
        label={t(field.title)}
        value={String(value)}
        items={field.options.map((option: any) =>
          typeof option === 'object'
            ? { value: String(option.value), label: t(option.title) }
            : String(option),
        )}
        onValueChange={(v) => {
          const selected = field.options.find(
            (option: any) => String(typeof option === 'object' ? option.value : option) === v,
          )
          if (selected !== undefined) set(typeof selected === 'object' ? selected.value : selected)
        }}
      />
    )
  if (field.type === 'number')
    return (
      <Input
        aria-label={t(field.title)}
        type="number"
        min={field.min}
        max={field.max}
        value={value}
        onChange={(e) => set(e.target.valueAsNumber)}
      />
    )
  if (field.type === 'string')
    return (
      <Input
        aria-label={t(field.title)}
        value={value || ''}
        onChange={(e) => set(e.target.value)}
      />
    )
  return <Switch label={t(field.title)} value={!!value} onChange={set} />
}
