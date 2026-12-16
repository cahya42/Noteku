import { useCallback, useEffect, useRef, useState } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import type { ImportPayload } from '../lib/export'
import { buildExportPayloadFromDb, parseImportPayload } from '../lib/export'
import {
  completeWebRedirect,
  getAccessToken,
  googleConfigured,
  loadSession,
  signInGoogle,
  signOutGoogle,
  type GoogleSession,
} from '../lib/googleAuth'
import { downloadSyncFile, findSyncFile, uploadSyncFile } from '../lib/googleDrive'

const LAST_SYNC_KEY = 'noteku-google-last-sync'

export type SyncStatus = 'idle' | 'syncing' | 'error'

export interface GoogleSyncState {
  configured: boolean
  email: string | null
  name: string | null
  status: SyncStatus
  lastSync: number | null
  error: string | null
  onSignIn: () => void
  onSignOut: () => void
  onSyncNow: () => void
}

interface Options {
  notes: unknown
  folders: unknown
  owner: string
  onMerge: (payload: ImportPayload) => Promise<void>
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : 'Sinkron gagal.'
}

export function useGoogleSync({ notes, folders, owner, onMerge }: Options): GoogleSyncState {
  const configured = googleConfigured()
  const [session, setSession] = useState<GoogleSession | null>(() => loadSession())
  const [status, setStatus] = useState<SyncStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [lastSync, setLastSync] = useState<number | null>(() => {
    const value = Number(localStorage.getItem(LAST_SYNC_KEY))
    return value > 0 ? value : null
  })

  const running = useRef(false)
  const pending = useRef<'full' | 'upload' | null>(null)
  const ownerRef = useRef(owner)
  ownerRef.current = owner
  const mergeRef = useRef(onMerge)
  mergeRef.current = onMerge
  const sessionRef = useRef(session)
  sessionRef.current = session

  const runSync = useCallback(async (mode: 'full' | 'upload') => {
    if (!sessionRef.current) return
    if (running.current) {
      if (mode === 'full' || !pending.current) pending.current = mode
      return
    }
    running.current = true
    setStatus('syncing')
    setError(null)
    try {
      const token = await getAccessToken()
      let file = await findSyncFile(token)
      if (mode === 'full' && file) {
        const text = await downloadSyncFile(token, file.id)
        const remote = parseImportPayload(text)
        await mergeRef.current(remote)
      }
      const payload = await buildExportPayloadFromDb(ownerRef.current)
      file = await uploadSyncFile(token, file?.id ?? null, JSON.stringify(payload))
      const now = Date.now()
      setLastSync(now)
      localStorage.setItem(LAST_SYNC_KEY, String(now))
      setStatus('idle')
    } catch (err) {
      setError(errorText(err))
      setStatus('error')
    } finally {
      running.current = false
      const next = pending.current
      pending.current = null
      if (next) void runSync(next)
    }
  }, [])

  // Finish the web redirect flow and sync after sign-in.
  const redirectHandled = useRef(false)
  useEffect(() => {
    if (!configured || Capacitor.getPlatform() !== 'web' || redirectHandled.current) return
    redirectHandled.current = true
    void completeWebRedirect()
      .then((result) => {
        if (!result) return
        setSession(result)
        void runSync('full')
      })
      .catch((err) => {
        setError(errorText(err))
        setStatus('error')
      })
  }, [configured, runSync])

  // Sync once when a saved session is found or a new session starts.
  useEffect(() => {
    if (session) void runSync('full')
  }, [session?.email, session?.accessToken, runSync])

  // Upload local changes shortly after they happen.
  useEffect(() => {
    if (!session) return
    const timer = setTimeout(() => { void runSync('upload') }, 2500)
    return () => clearTimeout(timer)
  }, [notes, folders, session, runSync])

  // Merge remote changes when the Android app comes back to the foreground.
  useEffect(() => {
    if (!session || !Capacitor.isNativePlatform()) return
    let handle: { remove: () => Promise<void> } | null = null
    let cancelled = false
    void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) void runSync('full')
    })
      .then((h) => {
        if (cancelled) void h.remove()
        else handle = h
      })
      .catch(() => {})
    return () => {
      cancelled = true
      if (handle) void handle.remove()
    }
  }, [session, runSync])

  const onSignIn = useCallback(() => {
    if (!configured) {
      setError('Google Client ID belum diatur.')
      setStatus('error')
      return
    }
    setError(null)
    if (Capacitor.getPlatform() === 'web') {
      // On the web the page redirects to Google, so the call does not resolve.
      void signInGoogle().catch((err) => {
        setError(errorText(err))
        setStatus('error')
      })
      return
    }
    setStatus('syncing')
    void signInGoogle()
      .then((result) => {
        if (result) setSession(result)
        else setStatus('idle')
      })
      .catch((err) => {
        setError(errorText(err))
        setStatus('error')
      })
  }, [configured])

  const onSignOut = useCallback(() => {
    void signOutGoogle().then(() => {
      setSession(null)
      setStatus('idle')
      setError(null)
      setLastSync(null)
      localStorage.removeItem(LAST_SYNC_KEY)
    })
  }, [])

  const onSyncNow = useCallback(() => {
    void runSync('full')
  }, [runSync])

  return {
    configured,
    email: session?.email ?? null,
    name: session?.name ?? null,
    status,
    lastSync,
    error,
    onSignIn,
    onSignOut,
    onSyncNow,
  }
}
