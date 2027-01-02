import { useEffect, useState } from 'react'
import { useQuery, useQueryClient, useViewLifecycle, useTranslation, watchFiles } from '@studio/sdk/react'
import { ErrorState, LoadingState } from '@studio/ui'
import { request } from './request'

const channelName = 'studio.privacy.statistics'

function useStatistics(token?: string) {
  useEffect(() => {
    if (!token) return
    const channel = new BroadcastChannel(channelName)
    let timer: number | undefined
    const controller = new AbortController()
    let stopped = false
    let running = false
    let full = true
    const paths = new Set<string>()
    function schedule() {
      clearTimeout(timer)
      timer = window.setTimeout(refresh, 100)
    }
    async function refresh() {
      if (running || stopped) return
      running = true
      const changes = full ? undefined : [...paths]
      paths.clear()
      full = false
      try {
        const result = await request('statistics', { token, changes }, undefined, controller.signal)
        if (!stopped)
          channel.postMessage(result.partial ? 'partial' : result.unsaved ? 'unsaved' : 'updated')
      } catch {
        if (!stopped) channel.postMessage('failed')
      } finally {
        running = false
        if (!stopped && (full || paths.size)) schedule()
      }
    }
    const unsubscribe = watchFiles((events) => {
      for (const event of events) {
        if (event.type === 'reset' || paths.size >= 2048) full = true
        else if (!full) paths.add(event.path)
      }
      schedule()
    })
    return () => {
      stopped = true
      controller.abort()
      clearTimeout(timer)
      unsubscribe()
      channel.close()
    }
  }, [token])
}

export function Counts({ token }: { token?: string }) {
  const visible = useViewLifecycle()
  useStatistics(visible ? token : undefined)
  const t = useTranslation()
  const cache = useQueryClient()
  const [stale, setStale] = useState(false)
  useEffect(() => {
    const channel = new BroadcastChannel(channelName)
    channel.onmessage = ({ data }) => {
      setStale(data !== 'updated')
      cache.invalidate(['public-counts'])
    }
    return () => channel.close()
  }, [cache])
  const { data, error } = useQuery({
    key: ['public-counts'],
    query: signal => request('cachedStatistics', {}, undefined, signal),
  })
  if (!visible) return null
  if (error) return <ErrorState compact>{t("Statistics unavailable")}</ErrorState>
  if (data === undefined) return <LoadingState compact>{t("Counting…")}</LoadingState>
  return (
    <div className="w-full">
      <dl className="grid grid-cols-3 gap-2">
        {(
          [
            ['encrypted', "Encrypted files"],
            ['masked', "Masked files"],
            ['parameters', "Masked fields"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{t(label)}</dt>
            <dd className="mt-1 break-all text-xl font-semibold tabular-nums">
              {data?.[key] ?? '—'}
            </dd>
          </div>
        ))}
      </dl>
      <small className="text-muted-foreground">
        {data
          ? t("Last updated") + ' ' + new Date(data.updatedAt).toLocaleString()
          : t("No counts yet. Unlock once to update.")}
      </small>
      {data?.partial ? (
        <small className="block">{t("Partial count of readable files")}</small>
      ) : (
        (stale || data?.unsaved) && <small className="block">{t("Could not update counts")}</small>
      )}
    </div>
  )
}
