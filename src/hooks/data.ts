import { useEffect, useState } from 'react'
import { useAuth } from '@/app/auth'
import { subscribeWebsites } from '@/services/websites'
import { subscribeDomains } from '@/services/workspace'
import type { Domain, Website } from '@/shared/types'

export function useWebsites() {
  const { workspaceId } = useAuth()
  const [sites, setSites] = useState<Website[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!workspaceId) return
    setSites(null)
    return subscribeWebsites(workspaceId, setSites, (e) => setError(e.message))
  }, [workspaceId])
  return { sites, error }
}

export function useDomains() {
  const { workspaceId } = useAuth()
  const [domains, setDomains] = useState<Domain[] | null>(null)
  useEffect(() => (workspaceId ? subscribeDomains(workspaceId, setDomains) : undefined), [workspaceId])
  return domains
}

export function useLive<T>(subscribe: (cb: (v: T) => void) => (() => void) | undefined, deps: unknown[], initial: T): T {
  const [v, setV] = useState<T>(initial)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => subscribe(setV), deps)
  return v
}
