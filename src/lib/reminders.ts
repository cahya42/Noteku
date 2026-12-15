import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { Note } from '../types'

const CHANNEL_ID = 'agenda'
const SOUND = 'agenda_alarm.wav'
const TEST_ALARM_ID = 2147483647
const TEST_DELAY_MS = 5000

export type AlarmPermission = 'granted' | 'denied' | 'prompt'

let webTimers: number[] = []
let channelReady = false
let lastScheduledKey = ''
let scheduleChain: Promise<void> = Promise.resolve()

function isNative() {
  return Capacitor.isNativePlatform()
}

/** ID notifikasi Android harus bilangan bulat 32-bit. */
function alarmId(value: string) {
  let h = 5381
  for (let i = 0; i < value.length; i++) h = ((h << 5) + h + value.charCodeAt(i)) | 0
  return (Math.abs(h) % 2147483646) + 1
}

interface AlarmEntry {
  id: number
  title: string
  body: string
  at: Date
}

function collectAlarms(notes: Note[], now = Date.now()): AlarmEntry[] {
  const out: AlarmEntry[] = []
  for (const note of notes) {
    for (const item of note.agenda ?? []) {
      if (item.alarmMinutes == null) continue
      if (item.kind === 'task' && item.done) continue
      const base = item.time
        ? new Date(`${item.date}T${item.time}:00`)
        : new Date(`${item.date}T09:00:00`)
      if (Number.isNaN(base.getTime())) continue
      const alarmAt = base.getTime() - item.alarmMinutes * 60_000
      if (alarmAt <= now) continue
      out.push({
        id: alarmId(item.id),
        title: item.text,
        body: `${note.title || 'Tanpa judul'} · ${item.date}${item.time ? ' ' + item.time : ''}`,
        at: new Date(alarmAt),
      })
    }
  }
  return out
}

async function ensureChannel() {
  if (channelReady) return
  await LocalNotifications.createChannel({
    id: CHANNEL_ID,
    name: 'Alarm agenda',
    description: 'Pengingat tugas dan acara',
    sound: SOUND,
    importance: 4,
    vibration: true,
    lights: true,
    lightColor: '#6366F1',
    visibility: 1,
  })
  channelReady = true
}

async function scheduleNative(notes: Note[]) {
  const alarms = collectAlarms(notes)
  const key = JSON.stringify(
    alarms.map((a) => [a.id, a.at.getTime(), a.title, a.body]),
  )
  if (key === lastScheduledKey) return
  await ensureChannel()
  const pending = await LocalNotifications.getPending()
  if (pending.notifications.length > 0) {
    await LocalNotifications.cancel({
      notifications: pending.notifications.map((n) => ({ id: n.id })),
    })
  }
  if (alarms.length > 0) {
    let exact = true
    try {
      const setting = await LocalNotifications.checkExactNotificationSetting()
      exact = setting.exact_alarm === 'granted'
    } catch {
      exact = false
    }
    await LocalNotifications.schedule({
      notifications: alarms.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        channelId: CHANNEL_ID,
        foreground: true,
        autoCancel: true,
        isExactNotification: exact,
        schedule: { at: a.at, allowWhileIdle: true },
      })),
    })
  }
  lastScheduledKey = key
}

function scheduleWebReminders(notes: Note[]) {
  webTimers.forEach((t) => clearTimeout(t))
  webTimers = []
  if (typeof window === 'undefined' || !('Notification' in window)) return
  const now = Date.now()
  const maxDelay = 7 * 24 * 60 * 60 * 1000
  for (const a of collectAlarms(notes, now)) {
    const delay = a.at.getTime() - now
    if (delay > maxDelay) continue
    const timer = window.setTimeout(() => {
      if (Notification.permission === 'granted') {
        new Notification(a.title, { body: a.body })
      }
    }, delay)
    webTimers.push(timer)
  }
}

/**
 * Jadwalkan alarm untuk semua item agenda.
 * Di APK memakai notifikasi lokal Android (tetap berbunyi walau aplikasi ditutup).
 * Di browser memakai Notification web selama halaman terbuka.
 */
export function scheduleAgendaReminders(notes: Note[]): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if (isNative()) {
    scheduleChain = scheduleChain
      .then(() => scheduleNative(notes))
      .catch((err) => {
        console.error('Gagal menjadwalkan alarm agenda', err)
      })
    return scheduleChain
  }
  scheduleWebReminders(notes)
  return Promise.resolve()
}

export async function getAlarmPermission(): Promise<AlarmPermission> {
  if (isNative()) {
    const status = await LocalNotifications.checkPermissions()
    if (status.display === 'granted') return 'granted'
    if (status.display === 'denied') return 'denied'
    return 'prompt'
  }
  if (typeof window === 'undefined' || !('Notification' in window)) return 'denied'
  if (Notification.permission === 'granted') return 'granted'
  if (Notification.permission === 'denied') return 'denied'
  return 'prompt'
}

async function requestNativeDisplayPermission(): Promise<AlarmPermission> {
  const current = await LocalNotifications.checkPermissions()
  if (current.display === 'granted') return 'granted'
  const status = current.display === 'denied' ? current : await LocalNotifications.requestPermissions()
  return status.display === 'granted' ? 'granted' : status.display === 'denied' ? 'denied' : 'prompt'
}

export async function requestAlarmPermission(): Promise<AlarmPermission> {
  if (isNative()) {
    const state = await requestNativeDisplayPermission()
    if (state === 'granted') {
      await ensureChannel().catch(() => {})
      try {
        const exact = await LocalNotifications.checkExactNotificationSetting()
        if (exact.exact_alarm !== 'granted') {
          await LocalNotifications.changeExactNotificationSetting()
        }
      } catch {
        // Pengaturan alarm tepat tidak tersedia di perangkat ini.
      }
    }
    return state
  }
  if (typeof window === 'undefined' || !('Notification' in window)) return 'denied'
  const result = await Notification.requestPermission()
  return result === 'granted' ? 'granted' : result === 'denied' ? 'denied' : 'prompt'
}

/** Kirim notifikasi alarm percobaan beberapa detik kemudian. */
export async function sendTestAlarm(): Promise<'sent' | 'denied' | 'error'> {
  try {
    const title = 'Tes alarm Noteku'
    const body = 'Alarm berfungsi di perangkat ini.'
    if (isNative()) {
      const state = await requestNativeDisplayPermission()
      if (state !== 'granted') return 'denied'
      await ensureChannel()
      let exact = true
      try {
        const setting = await LocalNotifications.checkExactNotificationSetting()
        exact = setting.exact_alarm === 'granted'
      } catch {
        exact = false
      }
      await LocalNotifications.schedule({
        notifications: [
          {
            id: TEST_ALARM_ID,
            title,
            body,
            channelId: CHANNEL_ID,
            foreground: true,
            autoCancel: true,
            isExactNotification: exact,
            schedule: { at: new Date(Date.now() + TEST_DELAY_MS), allowWhileIdle: true },
          },
        ],
      })
      return 'sent'
    }
    if (typeof window === 'undefined' || !('Notification' in window)) return 'denied'
    let permission = Notification.permission
    if (permission === 'default') permission = await Notification.requestPermission()
    if (permission !== 'granted') return 'denied'
    window.setTimeout(() => {
      new Notification(title, { body })
    }, TEST_DELAY_MS)
    return 'sent'
  } catch {
    return 'error'
  }
}
