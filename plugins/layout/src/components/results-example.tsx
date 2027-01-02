import { useEffect, useState } from 'react'
import { Button, Disclosure, EmptyState, ErrorState, Input, LoadingState, useLabels } from '@studio/ui'

const rows = ['Atlas', 'Birch', 'Cedar']

export default function ResultsExample() {
  const t = useLabels()
  const [query, setQuery] = useState('')
  const [phase, setPhase] = useState<'ready' | 'loading' | 'error'>('ready')
  useEffect(() => {
    if (phase !== 'loading') return
    const timer = setTimeout(() => setPhase('ready'), 700)
    return () => clearTimeout(timer)
  }, [phase])
  const matches = rows.filter(name => name.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <div className="grid w-full min-w-0 gap-2">
      <div className="flex flex-wrap gap-2">
        <Input className="min-w-0 flex-1 basis-40" type="search" aria-label={t('Search')}
          placeholder={t('Search')} value={query} onChange={e => setQuery(e.target.value)} />
        <Button variant="outline" disabled={phase !== 'ready'} onClick={() => setPhase('error')}>
          {t('Simulate error')}
        </Button>
      </div>
      {phase === 'loading' ? <LoadingState compact>{t('Loading…')}</LoadingState>
        : phase === 'error' ? (
          <ErrorState compact action={<Button variant="outline" onClick={() => setPhase('loading')}>{t('Retry')}</Button>}>
            {t('Service unavailable')}
          </ErrorState>
        ) : !matches.length ? (
          <EmptyState compact action={<Button variant="outline" onClick={() => setQuery('')}>{t('Clear search')}</Button>}>
            {t('No matches')}
          </EmptyState>
        ) : matches.map(name => (
          <Disclosure key={name} title={name}>
            <code>sample/{name.toLowerCase()}.md</code>
          </Disclosure>
        ))}
    </div>
  )
}
