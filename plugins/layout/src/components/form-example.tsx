import { useState } from 'react'
import { AppForm, useLabels } from '@studio/ui'

const defaults = {
  name: '',
  active: true,
  role: 'editor',
  notes: '',
  members: [] as { name: string }[],
}
export default function FormExample({ groups = false }: { groups?: boolean }) {
  const t = useLabels()
  const [saved, save] = useState('')
  return (
    <div className="w-full space-y-3">
      <AppForm<typeof defaults>
        defaultValues={defaults}
        size={groups ? 'sm' : 'default'}
        layout={groups ? { columns: { base: 1, sm: 2 } } : undefined}
        fields={
          groups
            ? [
                {
                  type: 'tab-group',
                  columnSpan: 2,
                  options: [
                    { label: t('General'), value: 'general' },
                    { label: t('Members'), value: 'members' },
                  ],
                },
                {
                  type: 'textarea',
                  columnSpan: 2,
                  group: 'general',
                  name: 'notes',
                  label: t('Notes'),
                },
                {
                  type: 'array',
                  columnSpan: 2,
                  group: 'members',
                  name: 'members',
                  label: t('Members'),
                  props: {
                    itemLabel: t('Member'),
                    fields: [{ type: 'input', name: 'name', label: t('Name') }],
                  },
                },
              ]
            : [
                {
                  type: 'input',
                  name: 'name',
                  label: t('Name'),
                  required: true,
                },
                { type: 'switch', name: 'active', label: t('Active') },
                {
                  type: 'select',
                  name: 'role',
                  label: t('Role'),
                  visibleWhen: (v) => v.active,
                  options: [
                    { label: t('Editor'), value: 'editor' },
                    { label: t('Reader'), value: 'reader' },
                  ],
                },
              ]
        }
        onValidate={({ values }) => {
          if (!groups && !values.name.trim()) return { path: 'name', message: t('Name is required') }
        }}
        actions={[
          { key: 'reset', type: 'reset', label: t('Reset') },
          { key: 'save', type: 'submit', label: t('Save') },
        ]}
        onReset={() => save('')}
        onSubmit={(values) => save(JSON.stringify(values))}
      />
      <output className="block break-all">{saved}</output>
    </div>
  )
}
