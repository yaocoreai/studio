import { useRef, useState } from 'react'
import { useStudio } from '@studio/sdk/react'
import { useLabels } from '@studio/ui'

export function useSaveFeedback() {
  const { notice } = useStudio()
  const t = useLabels()
  const dirty = useRef(false)
  const [error, setError] = useState('')
  function fail(message: string) {
    setError(message)
    if (message) notice(message, 'error')
  }
  function reset() {
    dirty.current = false
    fail('')
  }
  function changed() {
    fail('')
    if (!dirty.current) notice(t('Unsaved changes'), 'warning')
    dirty.current = true
  }
  function saved(message: string, fallback?: string) {
    reset()
    notice(t(message, fallback), 'success')
  }
  return { changed, saved, reset, error, fail }
}
