type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
let installed = false
const listeners = new Set<(state: InstallState) => void>()

export interface InstallState {
  canInstall: boolean
  isInstalled: boolean
  isIos: boolean
}

function detectIos() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  const isIosDevice = /iPad|iPhone|iPod/.test(ua)
  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  return isIosDevice && !isStandalone
}

function currentState(): InstallState {
  const standalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true)
  return {
    canInstall: Boolean(deferredPrompt),
    isInstalled: installed || standalone,
    isIos: detectIos(),
  }
}

function emit() {
  const state = currentState()
  listeners.forEach((listener) => listener(state))
}

export function initPwaInstall() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    installed = false
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    installed = true
    emit()
  })
}

export function getInstallState(): InstallState {
  return currentState()
}

export function subscribeInstall(listener: (state: InstallState) => void) {
  listeners.add(listener)
  listener(currentState())
  return () => {
    listeners.delete(listener)
  }
}

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable'
  const promptEvent = deferredPrompt
  await promptEvent.prompt()
  const choice = await promptEvent.userChoice
  if (choice.outcome === 'accepted') {
    deferredPrompt = null
    installed = true
  }
  emit()
  return choice.outcome
}
