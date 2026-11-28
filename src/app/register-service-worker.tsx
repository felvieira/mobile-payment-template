'use client'

import { useEffect } from 'react'
import { isTauri } from '@/lib/platform'

export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || isTauri() || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // The web app still works when browser policy disables service workers.
    })
  }, [])
  return null
}
