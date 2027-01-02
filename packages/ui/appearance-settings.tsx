import { defaultLanguages, useStudio, useTranslation } from '@studio/sdk/react'
import { Button, SelectField } from './index'

function ProviderOrder() {
  const s = useStudio()
  const t = useTranslation()
  const { language, languageProviders = {} } = s.config
  const rows = s.registry.get('ui.languages').filter((row) => row.id === language)
  if (rows.length < 2) return null
  const entries = rows.map((row) => ({
    value: row.owner + ':' + row.id,
    label: row.owner || row.id,
  }))
  const selected = (languageProviders[language] ?? []).filter((id: string) =>
    entries.some((row) => row.value === id),
  )
  const choices = entries.filter((row) => !selected.includes(row.value))
  const save = (ids: string[]) =>
    s.configure('languageProviders', { ...languageProviders, [language]: ids })
  return (
    <div className="mb-5 grid gap-2">
      <SelectField
        label={t('Translation providers')}
        value="default"
        items={[{ value: 'default', label: t('Translation providers') }, ...choices]}
        onValueChange={(id) => {
          if (id !== 'default') save([id, ...selected])
        }}
      />
      {selected.map((id: string, i: number) => (
        <div className="flex items-center gap-2" key={id}>
          <span className="grow">
            {i + 1}. {id}
          </span>
          <Button
            variant="outline"
            disabled={!i}
            aria-label={t('Move up')}
            onClick={() => {
              const next = [...selected]
              next.splice(i, 1)
              next.splice(i - 1, 0, id)
              save(next)
            }}
          >
            ↑
          </Button>
          <Button variant="outline" onClick={() => save(selected.filter((item: string) => item !== id))}>
            {t('Remove')}
          </Button>
        </div>
      ))}
    </div>
  )
}

/** Shared preferences for any trusted shell. No dependency on the default layout. */
export function AppearanceSettings() {
  const s = useStudio()
  const t = useTranslation()
  return (
    <>
      <label className="flex items-center justify-between gap-3 mb-5 text-sm">
        {t('Language')}
        <SelectField
          label={'Language'}
          value={s.config.languagePreference === 'system' ? 'system' : s.config.language}
          onValueChange={(v) => s.configure('language', v)}
          items={[
            ...new Map(
              [
                { id: 'system', title: t('Follow system') },
                ...defaultLanguages,
                ...s.registry.get('ui.languages').map((row) => ({
                  id: row.id,
                  title: row.title || row.id,
                })),
              ].map((row) => [row.id, row]),
            ).values(),
          ].map((row) => ({ value: row.id, label: row.title }))}
        />
      </label>
      <ProviderOrder />
      {[
        ['shell.root', 'layout', 'Layout'],
        ['ui.themes', 'themeId', 'Theme'],
        ['ui.icons', 'iconId', 'Icons'],
        ['ui.fonts', 'sansFont', 'Font', 'sans'],
        ['ui.fonts', 'monoFont', 'Monospace font', 'mono'],
      ].map(([slot, field, title, role]) => {
        const rows = s.registry.get(slot).filter((row) => !role || row.role === role)
        if (!rows.length || (field === 'layout' && rows.length < 2)) return null
        const items = rows.map((row) => ({
          value: row.owner + ':' + row.id,
          label:
            (row.title || row.id) +
            (rows.some((other) => other.id === row.id && other.owner !== row.owner)
              ? ' · ' + row.owner
              : ''),
        }))
        return (
          <label key={field} className="flex items-center justify-between gap-3 mb-5 text-sm">
            {t(title)}
            <SelectField
              label={t(title)}
              value={items.some((i) => i.value === s.config[field]) ? s.config[field] : 'default'}
              items={[{ value: 'default', label: t('Default') }, ...items]}
              onValueChange={(v) => s.configure(field, v)}
            />
          </label>
        )
      })}
      <div className="theme-picks">
        {[
          ['light', 'Paper light'],
          ['dark', 'Midnight dark'],
        ].map(([k, v]) => (
          <Button
            variant="unstyled"
            key={k}
            data-theme={k}
            aria-pressed={(s.config.theme || 'light') === k}
            onClick={() => s.configure('theme', k)}
          >
            <span>
              <i />
              <i />
              <i />
            </span>
            {t(v)}
          </Button>
        ))}
      </div>
    </>
  )
}
