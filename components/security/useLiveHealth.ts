'use client'

import { useEffect, useState } from 'react'
import type { SystemHealth } from '../../lib/api/health'

const POLL_MS = 5_000
// A burst of changes (someone opening several borrowers) loads once
const PUSH_DELAY_MS = 1_000

// Live numbers for System health, only while the page is open and the tab is showing:
//   - push: the API says "something changed" (sign-in, wrong password, sign-out, borrower details opened, sign-in ended)
//   - poll: every 5 seconds, which also catches an API or database that stopped answering
export function useLiveHealth(initial: SystemHealth) {
  const [health, setHealth] = useState(initial)
  const [updatedAt, setUpdatedAt] = useState(() => Date.now())
  const [live, setLive] = useState(false)

  useEffect(() => {
    let stopped = false
    let busy = false
    let pushTimer: ReturnType<typeof setTimeout> | null = null
    let source: EventSource | null = null

    const load = async () => {
      if (busy || stopped) return
      busy = true
      try {
        const response = await fetch('/config/health/data', { cache: 'no-store' })
        if (!response.ok) throw new Error('health data')
        const next = (await response.json()) as SystemHealth
        if (!stopped) {
          setHealth(next)
          setUpdatedAt(Date.now())
        }
      } catch {
        // The site's server didn't answer: show the API as not reachable and keep the last lists
        if (!stopped) {
          setHealth(current => ({ ...current, apiMs: null }))
          setUpdatedAt(Date.now())
        }
      }
      busy = false
    }

    const loadSoon = () => {
      if (pushTimer) return
      pushTimer = setTimeout(() => {
        pushTimer = null
        load()
      }, PUSH_DELAY_MS)
    }

    const open = () => {
      if (source) return
      source = new EventSource('/config/health/stream')
      source.onopen = () => setLive(true)
      // The browser reconnects by itself; until then the 5-second check carries on
      source.onerror = () => setLive(false)
      source.addEventListener('change', loadSoon)
    }

    const close = () => {
      source?.close()
      source = null
      setLive(false)
    }

    const onVisibility = () => {
      if (document.hidden) {
        close()
      } else {
        open()
        load()
      }
    }

    if (!document.hidden) open()
    const poll = setInterval(() => {
      if (!document.hidden) load()
    }, POLL_MS)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      stopped = true
      clearInterval(poll)
      if (pushTimer) clearTimeout(pushTimer)
      document.removeEventListener('visibilitychange', onVisibility)
      source?.close()
    }
  }, [])

  return { health, live, updatedAt }
}
