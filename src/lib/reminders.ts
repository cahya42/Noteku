import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { AgendaRepeat, Note } from '../types'

const CHANNEL_ID = 'agenda'
const SOUND = 'agenda_alarm.wav'
const TEST_ALARM_ID = 2147483647
const TEST_DELAY_MS = 5000

/** Batas jumlah alarm terjadwal sekaligus agar aman di Android. */
const MAX_ALARMS = 450
const REPEAT_LIMITS: Record<AgendaRepeat, number> = {
  daily: 120, // 4 bulan ke depan, diperpanjang tiap aplikasi dibuka
  weekly: 52, // 1 tahun
  monthly: 24, // 2 tahun
}

export type AlarmPermission = 'granted' | 'denied' | 'prompt'

let webTimers: number[] = []
let webNotes: Note[] = []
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

/** Waktu kemunculan ke-n dari alarm berulang, dengan tanggal awal sebagai acuan. */
function addOccurrence(first: Date, repeat: AgendaRepeat, n: number): Date {
  const hours = first.getHours()
  const minutes = first.getMinutes()
  if (repeat === 'daily') {
    return new Date(first.getFullYear(), first.getMonth(), first.getDate() + n, hours, minutes)
  }
  if (repeat === 'weekly') {
    return new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7 * n, hours, minutes)
  }
  const target = new Date(first.getFullYear(), first.getMonth() + n, 1, hours, minutes)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(first.getDate(), lastDay))
  return target
}

function dateStrOf(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function collectAlarms(notes: Note[], now = Date.now()): AlarmEntry[] {
  const out: AlarmEntry[] = []
  for (const note of notes) {
    for (const item of note.agenda ?? []) {
      if (item.alarmMinutes == null) continue
      const offsetMs = item.alarmMinutes * 60_000
      const base = item.time
        ? new Date(`${item.date}T${item.time}:00`)
        : new Date(`${item.date}T09:00:00`)
      if (Number.isNaN(base.getTime())) continue
      const body = `${note.title || 'Tanpa judul'} · ${item.date}${item.time ? ' ' + item.time : ''}`
      if (!item.repeat) {
        if (item.kind === 'task' && item.done) continue
        const firstTime = base.getTime() - offsetMs
        if (firstTime <= now) continue
        out.push({ id: alarmId(item.id), title: item.text, body, at: new Date(firstTime) })
        continue
      }
      // Agenda berulang: status selesai hanya berlaku untuk tanggal tertentu di doneDates.
      let n = 0
      if (base.getTime() - offsetMs <= now) {
        const elapsed = now + offsetMs - base.getTime()
        if (item.repeat === 'daily') n = Math.max(0, Math.floor(elapsed / (24 * 60 * 60 * 1000)))
        else if (item.repeat === 'weekly') n = Math.max(0, Math.floor(elapsed / (7 * 24 * 60 * 60 * 1000)))
        else {
          const today = new Date(now)
          n = Math.max(0, (today.getFullYear() - base.getFullYear()) * 12 + (today.getMonth() - base.getMonth()) - 1)
        }
        while (addOccurrence(base, item.repeat, n).getTime() - offsetMs <= now) n++
      }
      const limit = REPEAT_LIMITS[item.repeat]
      let added = 0
      for (let i = 0; added < limit && i < limit * 2; i++) {
        const eventAt = addOccurrence(base, item.repeat, n + i)
        const alarmAt = new Date(eventAt.getTime() - offsetMs)
        if (alarmAt.getTime() <= now) continue
        if (item.kind === 'task' && item.doneDates?.includes(dateStrOf(eventAt))) continue
        out.push({
          id: alarmId(`${item.id}#${eventAt.getTime()}`),
          title: item.text,
          body,
          at: alarmAt,
        })
        added++
      }
    }
  }
  out.sort((a, b) => a.at.getTime() - b.at.getTime())
  return out.slice(0, MAX_ALARMS)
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
  const key = JSON.stringify(alarms.map((a) => [a.id, a.at.getTime(), a.title, a.body]))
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
  webNotes = notes
  if (typeof window === 'undefined' || !('Notification' in window)) return
  const now = Date.now()
  const maxDelay = 7 * 24 * 60 * 60 * 1000
  for (const a of collectAlarms(notes, now)) {
    const delay = a.at.getTime() - now
    if (delay <= 0 || delay > maxDelay) continue
    const timer = window.setTimeout(() => {
      if (Notification.permission === 'granted') {
        new Notification(a.title, { body: a.body })
      }
      window.setTimeout(() => scheduleWebReminders(webNotes), 0)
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
