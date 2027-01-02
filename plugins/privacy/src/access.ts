import { currentText } from '@studio/sdk/react'
import { useEffect, useState } from 'react'
import { useStudio } from '@studio/sdk/react'
import { request } from './request'

// Only the privacy origin in this tab holds the session handle.
const key = 'studio.private.access'
type Grant = { token: string; expiresAt: number; idleMinutes: number; revision: number; id: string }
function read(): Grant | null {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || 'null')
    return data?.token && (data.expiresAt === 0 || data.expiresAt > Date.now()) ? data : null
  } catch {
    return null
  }
}
export function grant({ token, expiresAt, idleMinutes, revision }: Grant) {
  store({ token, expiresAt, idleMinutes, revision, id: crypto.randomUUID() })
}
function store(data: Grant) {
  sessionStorage.setItem(key, JSON.stringify(data))
  window.dispatchEvent(new Event('access-change'))
}
export function deadline(expiresAt: number) {
  return expiresAt
    ? new Date(expiresAt).toLocaleString() + currentText(" Auto-lock")
    : currentText("No timeout (lock manually)")
}
export async function updateAccess(token: string, minutes?: number) {
  const result = await request(minutes === undefined ? 'activity' : 'setIdleMinutes', {
    token,
    minutes,
  })
  const active = read()
  if (active?.token === token && result.revision > active.revision) store({ ...active, ...result })
}

// Subscribe once in the persistent overlay. Coalesce bursts and include the last input.
export function useActivity() {
  const { onUserActivity } = useStudio()
  useEffect(() => {
    let lastInput = 0
    let timer: number | undefined
    const unsubscribe = onUserActivity(() => {
      lastInput = performance.now()
      if (timer !== undefined) return
      const active = read()
      if (!active?.expiresAt) return
      const flush = () => {
        timer = undefined
        const current = read()
        if (!current?.expiresAt || current.token !== active.token) return
        const quiet = performance.now() - lastInput
        // Send one renewal after a burst, or before the existing grant runs out.
        if (quiet < 700 && current.expiresAt - Date.now() > 5000) {
          timer = window.setTimeout(flush, 700 - quiet)
          return
        }
        void updateAccess(active.token).catch(() => lockAccess(active.token))
      }
      timer = window.setTimeout(flush, active.expiresAt - Date.now() > 5000 ? 700 : 0)
    })
    return () => {
      unsubscribe()
      clearTimeout(timer)
    }
  }, [onUserActivity])
}
export function lockAccess(token = read()?.token) {
  if (token && read()?.token && read()?.token !== token) return
  sessionStorage.removeItem(key)
  window.dispatchEvent(new Event('access-change'))
  if (token) void request('lock', { token }).catch(() => {})
}
export function useAccess(validateSession = false) {
  const [access, set] = useState(read)
  useEffect(() => {
    const sync = () => set(read())
    const channel = new BroadcastChannel('studio-privacy')
    channel.onmessage = () => lockAccess()
    addEventListener('access-change', sync)
    addEventListener('storage', sync)
    sync()
    return () => {
      channel.close()
      removeEventListener('access-change', sync)
      removeEventListener('storage', sync)
    }
  }, [])
  const token = access?.token,
    expiresAt = access?.expiresAt
  useEffect(() => {
    if (!token) return
    const close = () => lockAccess(token)
    const check = () => {
      if (!read()) return close()
      void request('session', { token }).catch(close)
    }
    // Only the persistent overlay monitors server-side revocation.
    const interval = validateSession ? setInterval(check, 10000) : undefined
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    check()
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
    }
  }, [token, validateSession])
  useEffect(() => {
    if (!token || !expiresAt) return
    const close = () => lockAccess(token)
    let timeout: number | undefined
    const schedule = () => {
      const active = read()
      if (!active) return close()
      if (active.token === token && active.expiresAt)
        timeout = window.setTimeout(schedule, Math.min(2147483647, active.expiresAt - Date.now()))
    }
    schedule()
    return () => clearTimeout(timeout)
  }, [token, expiresAt])
  return access
}
