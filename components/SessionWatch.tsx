'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

// A plain GET, not a server action: an action re-rendered the page and broke 404 pages.
// No cookie at all makes the proxy redirect to /login, which also means the session is gone.
async function sessionAlive() {
  const response = await fetch('/api/session', { cache: 'no-store', redirect: 'manual' })
  if (response.type === 'opaqueredirect') return false
  if (!response.ok) throw new Error('session check failed')
  return Boolean(((await response.json()) as { alive?: boolean }).alive)
}

// Logs out an idle tab once the API says the session ended (8 hours, or revoked).
export default function SessionWatch() {
  const router = useRouter()

  useEffect(() => {
    let busy = false
    const check = async () => {
      if (busy || document.hidden) return
      busy = true
      try {
        if (!(await sessionAlive())) router.replace('/login?expired=1')
      } catch {
        // API or network down: keep the user on the page
      }
      busy = false
    }
    const timer = setInterval(check, 60_000)
    const onShow = () => {
      if (!document.hidden) check()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [router])

  return null
}
