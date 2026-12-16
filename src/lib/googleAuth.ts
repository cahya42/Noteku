import { Capacitor } from '@capacitor/core'
import { GoogleSignIn } from '@capawesome/capacitor-google-sign-in'

export const GOOGLE_CLIENT_ID = String(import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim()
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

const SESSION_KEY = 'noteku-google-session'
const TOKEN_LIFETIME = 55 * 60 * 1000

export interface GoogleSession {
  email: string
  name: string
  accessToken: string
  expiresAt: number
}

let initialized = false

export function googleConfigured(): boolean {
  return Boolean(GOOGLE_CLIENT_ID)
}

export function loadSession(): GoogleSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as GoogleSession
    if (!value?.accessToken || !value.email) return null
    return value
  } catch {
    return null
  }
}

export function saveSession(session: GoogleSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY)
}

async function initialize(): Promise<void> {
  if (!GOOGLE_CLIENT_ID) throw new Error('Google Client ID belum diatur.')
  if (initialized) return
  await GoogleSignIn.initialize({
    clientId: GOOGLE_CLIENT_ID,
    scopes: [DRIVE_SCOPE],
    ...(Capacitor.getPlatform() === 'web'
      ? { redirectUrl: `${window.location.origin}${window.location.pathname}` }
      : {}),
  })
  initialized = true
}

function toSession(result: {
  email: string | null
  displayName: string | null
  accessToken: string | null
}): GoogleSession {
  if (!result.accessToken) throw new Error('Google tidak memberi izin Drive. Coba lagi.')
  return {
    email: result.email ?? '',
    name: result.displayName ?? '',
    accessToken: result.accessToken,
    expiresAt: Date.now() + TOKEN_LIFETIME,
  }
}

// On the web the plugin redirects to Google, so this promise does not resolve.
export async function signInGoogle(): Promise<GoogleSession | null> {
  await initialize()
  const result = await GoogleSignIn.signIn()
  if (!result) return null
  const session = toSession(result)
  saveSession(session)
  return session
}

let webRedirectPromise: Promise<GoogleSession | null> | null = null

async function handleWebRedirect(): Promise<GoogleSession | null> {
  const hash = new URLSearchParams(window.location.hash.substring(1))
  const fromGoogle = hash.has('id_token') || hash.has('access_token') || hash.has('error')
  if (!fromGoogle) return null
  await initialize()
  const result = await GoogleSignIn.handleRedirectCallback()
  const session = toSession(result)
  saveSession(session)
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = ''
  window.history.replaceState({}, '', url.toString())
  return session
}

// Complete the redirect flow after Google sends the browser back to the app.
// The promise is shared so a repeated call (e.g. React StrictMode) does not
// consume the callback twice.
export function completeWebRedirect(): Promise<GoogleSession | null> {
  if (Capacitor.getPlatform() !== 'web') return Promise.resolve(null)
  if (!webRedirectPromise) webRedirectPromise = handleWebRedirect()
  return webRedirectPromise
}

export async function getAccessToken(): Promise<string> {
  const session = loadSession()
  if (!session) throw new Error('Belum masuk dengan Google.')
  if (session.expiresAt > Date.now() + 60_000) return session.accessToken

  if (Capacitor.isNativePlatform()) {
    await initialize()
    const result = await GoogleSignIn.authorize({ scopes: [DRIVE_SCOPE] })
    const renewed: GoogleSession = {
      ...session,
      accessToken: result.accessToken,
      expiresAt: Date.now() + TOKEN_LIFETIME,
    }
    saveSession(renewed)
    return renewed.accessToken
  }

  throw new Error('Sesi Google berakhir. Masuk lagi dengan Google.')
}

export async function signOutGoogle(): Promise<void> {
  try {
    await GoogleSignIn.signOut()
  } catch {
    // The local session must still be removed when the plugin has no session.
  }
  clearSession()
}
