'use client'

// PWA registrar (Pro tier): registers /sw.js on mount. The service worker uses
// network-first for everything and only falls back to the cached shell when
// offline, so it can never serve a stale build - in dev or in production.

import { useEffect } from 'react'

export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!('serviceWorker' in navigator)) return
    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .catch(() => {
          // Not fatal: the app is fully usable without offline support.
        })
    }
    if (document.readyState === 'complete') register()
    else window.addEventListener('load', register, { once: true })
    return () => window.removeEventListener('load', register)
  }, [])
  return null
}
