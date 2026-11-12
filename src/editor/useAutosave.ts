import { useCallback, useEffect, useRef, useState } from 'react'
import { RevisionConflictError } from '@/services/websites'

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict' | 'offline'

type Saver = (json: string, baseRevision: number) => Promise<number>

const BACKUP_PREFIX = 'lps.backup.'
const DEBOUNCE_MS = 1200

export type Backup = { json: string; baseRevision: number; at: number }

export function readBackup(key: string): Backup | null {
  try {
    const raw = localStorage.getItem(BACKUP_PREFIX + key)
    return raw ? (JSON.parse(raw) as Backup) : null
  } catch {
    return null
  }
}
export function clearBackup(key: string) {
  try {
    localStorage.removeItem(BACKUP_PREFIX + key)
  } catch {
    /* ignore */
  }
}

/**
 * Debounced autosave with optimistic concurrency.
 * - Only one save is in flight at a time; newer content queues behind it, so writes land in order.
 * - Every save carries the revision it was based on; the server rejects stale revisions (conflict).
 * - Network failures retry with backoff, and the latest content is mirrored to localStorage
 *   so a crash or closed tab never loses work.
 */
export function useAutosave(opts: { key: string; initialJson: string; initialRevision: number; save: Saver; enabled: boolean }) {
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(opts.initialJson)
  const saved = useRef(opts.initialJson)
  const revision = useRef(opts.initialRevision)
  const inFlight = useRef<Promise<void> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retries = useRef(0)
  const saveRef = useRef(opts.save)
  saveRef.current = opts.save
  const blocked = useRef(false)

  const writeBackup = useCallback(() => {
    try {
      if (latest.current === saved.current) clearBackup(opts.key)
      else localStorage.setItem(BACKUP_PREFIX + opts.key, JSON.stringify({ json: latest.current, baseRevision: revision.current, at: Date.now() } satisfies Backup))
    } catch {
      /* storage full or unavailable */
    }
  }, [opts.key])

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
    if (!opts.enabled || blocked.current) return latest.current === saved.current
    if (inFlight.current) {
      await inFlight.current.catch(() => {})
      return flush()
    }
    if (latest.current === saved.current) {
      setStatus('saved')
      return true
    }
    const json = latest.current
    setStatus('saving')
    let ok = false
    inFlight.current = (async () => {
      try {
        const rev = await saveRef.current(json, revision.current)
        revision.current = rev
        saved.current = json
        retries.current = 0
        setError(null)
        setLastSavedAt(new Date())
        ok = true
        writeBackup()
      } catch (e) {
        if (e instanceof RevisionConflictError) {
          blocked.current = true
          setStatus('conflict')
          setError(e.message)
          return
        }
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false
        setStatus(offline ? 'offline' : 'error')
        setError(e instanceof Error ? e.message : String(e))
        const delay = Math.min(60_000, 2000 * 2 ** retries.current++)
        timer.current = setTimeout(() => void flush(), delay)
      }
    })()
    await inFlight.current
    inFlight.current = null
    if (ok) {
      if (latest.current !== saved.current) {
        setStatus('dirty')
        timer.current = setTimeout(() => void flush(), DEBOUNCE_MS)
      } else setStatus('saved')
    }
    return ok && latest.current === saved.current
  }, [opts.enabled, writeBackup])

  const onChange = useCallback(
    (json: string) => {
      if (json === latest.current) return
      latest.current = json
      writeBackup()
      if (blocked.current) return
      setStatus((s) => (s === 'saving' ? s : 'dirty'))
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush(), DEBOUNCE_MS)
    },
    [flush, writeBackup],
  )
  const onChangeData = useCallback((data: unknown) => onChange(JSON.stringify(data)), [onChange])

  /** After a conflict: adopt the remote revision and write our content over it. */
  const forceOverwrite = useCallback(
    async (remoteRevision: number) => {
      revision.current = remoteRevision
      blocked.current = false
      saved.current = ''
      return flush()
    },
    [flush],
  )

  useEffect(() => {
    const onOnline = () => void flush()
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (latest.current !== saved.current) {
        void flush()
        e.preventDefault()
      }
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('beforeunload', beforeUnload)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('beforeunload', beforeUnload)
      if (timer.current) clearTimeout(timer.current)
      // Best-effort save on unmount (navigating away inside the app).
      if (latest.current !== saved.current && !blocked.current && opts.enabled) void saveRef.current(latest.current, revision.current).then(() => clearBackup(opts.key)).catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { status, error, lastSavedAt, onChange, onChangeData, flush, forceOverwrite, revision }
}
