import { useSyncExternalStore } from 'react'
import { desktop } from '../api'

export type UpdateState = { enabled: boolean; version: string }

declare global {
  interface Window {
    __mixiaUpdates?: UpdateState
  }
}

function subscribe(refresh: () => void) {
  window.addEventListener('mixia-updates', refresh)
  return () => window.removeEventListener('mixia-updates', refresh)
}

const snapshot = () => (desktop ? window.__mixiaUpdates : undefined)

export function useUpdateNotice() {
  return useSyncExternalStore(subscribe, snapshot)
}
