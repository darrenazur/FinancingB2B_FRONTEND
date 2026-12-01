'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { sessionAlive } from '../app/login/actions'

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
