import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { LocalNotificationSchema } from '@capacitor/local-notifications'
import type { AgendaRepeat, Note } from '../types'
import { addDaysStr, isDoneOn, listOccurrenceDates, occursOnDate, toDateStr, todayStr } from './agenda'
import { scheduleAlarmSound, cancelAlarmSound, stopAlarmSound, isNativeAlarmSound } from './alarmSound'

const CHANNEL_ID = 'agenda-silent-v2'
const ACTION_TYPE = 'AGENDA_ALARM'
const TEST_ALARM_ID = 2147483647
const TEST_DELAY_MS = 5000
const SNOOZE_MS = 10 * 60 * 1000
const SUMMARY_DAYS = 14

/** Batas jumlah alarm terjadwal sekaligus agar aman di Android. */
const MAX_ALARMS = 420
const REPEAT_LIMITS: Record<AgendaRepeat, number> = {
  daily: 180, // 6 bulan, diperpanjang berkala
  weekly: 104, // 2 tahun
  monthly: 36, // 3 tahun
}

export type AlarmPermission = 'granted' | 'denied' | 'prompt'

export interface ReminderOptions {
  summaryEnabled?: boolean
  summaryTime?: string
  alarmMode?: 'short' | 'untilDismissed'
}

export interface AlarmExtra {
  noteId: string
  itemId: string
  date: string
}

export interface UpcomingAlarm {
  title: string
  body: string
  at: Date
}

const SOUND_IDS_KEY = 'noteku-scheduled-sound-ids'
let scheduledSoundIds: string[] = (() => {
  try {
    const raw = localStorage.getItem(SOUND_IDS_KEY)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
})()
let webTimers: number[] = []
let webNotes: Note[] = []
let webOptions: ReminderOptions = {}
let setupReady = false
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
  extra?: AlarmExtra
}

function alarmBaseTime(notes: Note[], now = Date.now()): AlarmEntry[] {
  const out: AlarmEntry[] = []
  for (const note of notes) {
    for (const item of note.agenda ?? []) {
      if (item.alarmMinutes == null) continue
      const offsetMs = item.alarmMinutes * 60_000
      const timeStr = item.time || item.alarmTime || '09:00'
      const first = new Date(`${item.date}T${timeStr}:00`)
      if (Number.isNaN(first.getTime())) continue
      const noteTitle = note.title || 'Tanpa judul'
      if (!item.repeat) {
        if (item.kind === 'task' && item.done) continue
        const alarmAt = first.getTime() - offsetMs
        if (alarmAt <= now) continue
        out.push({
          id: alarmId(item.id),
          title: item.text,
          body: `${noteTitle} · ${item.date}${item.time ? ' ' + item.time : ''}${item.location ? ' · ' + item.location : ''}`,
          at: new Date(alarmAt),
          extra: { noteId: note.id, itemId: item.id, date: item.date },
        })
        continue
      }
      const limit = REPEAT_LIMITS[item.repeat]
      const fromDate = toDateStr(new Date(now + offsetMs))
      const dates = listOccurrenceDates(item, fromDate, limit * 2)
      let added = 0
      for (const d of dates) {
        if (added >= limit) break
        if (item.kind === 'task' && isDoneOn(item, d)) continue
        const eventAt = new Date(`${d}T${timeStr}:00`)
        if (Number.isNaN(eventAt.getTime())) continue
        const alarmAt = eventAt.getTime() - offsetMs
        if (alarmAt <= now) continue
        out.push({
          id: alarmId(`${item.id}#${d}`),
          title: item.text,
          body: `${noteTitle} · ${d}${item.time ? ' ' + item.time : ''}${item.location ? ' · ' + item.location : ''}`,
          at: new Date(alarmAt),
          extra: { noteId: note.id, itemId: item.id, date: d },
        })
        added++
      }
    }
  }
  return out
}

function collectAlarms(notes: Note[], now = Date.now()): AlarmEntry[] {
  const out = alarmBaseTime(notes, now)
  out.sort((a, b) => a.at.getTime() - b.at.getTime())
  return out.slice(0, MAX_ALARMS)
}

function collectSummaries(notes: Note[], options: ReminderOptions, now = Date.now()): AlarmEntry[] {
  if (!options.summaryEnabled) return []
  const timeStr = /^\d{2}:\d{2}$/.test(options.summaryTime ?? '') ? options.summaryTime! : '07:00'
  const out: AlarmEntry[] = []
  const today = todayStr()
  for (let i = 0; i < SUMMARY_DAYS; i++) {
    const ds = addDaysStr(today, i)
    const at = new Date(`${ds}T${timeStr}:00`)
    if (Number.isNaN(at.getTime()) || at.getTime() <= now) continue
    const lines: string[] = []
    for (const note of notes) {
      for (const item of note.agenda ?? []) {
        if (!occursOnDate(item, ds)) continue
        if (item.kind === 'task' && isDoneOn(item, ds)) continue
        lines.push(`${item.time ? item.time + ' ' : ''}${item.text}${item.location ? ' (' + item.location + ')' : ''}`)
      }
    }
    if (lines.length === 0) continue
    const shown = lines.slice(0, 4).join(', ') + (lines.length > 4 ? `, +${lines.length - 4} lagi` : '')
    out.push({
      id: alarmId(`summary#${ds}`),
      title: i === 0 ? 'Agenda hari ini' : `Agenda ${ds}`,
      body: shown,
      at,
    })
  }
  return out
}

/** Daftar alarm agenda mendatang untuk ditampilkan di kalender. */
export function getUpcomingAlarms(notes: Note[], limit = 5): UpcomingAlarm[] {
  return alarmBaseTime(notes).slice(0, limit).map((a) => ({ title: a.title, body: a.body, at: a.at }))
}

async function ensureSetup() {
  if (setupReady) return
  await LocalNotifications.createChannel({
    id: CHANNEL_ID,
    name: 'Alarm agenda',
    description: 'Pengingat tugas dan acara',
    // Bunyi diatur oleh layanan native AlarmSound agar bisa berulang/singkat.
    importance: 4,
    vibration: true,
    lights: true,
    lightColor: '#6366F1',
    visibility: 1,
  })
  // Hapus kanal lama yang masih berbunyi (jika ada).
  try { await LocalNotifications.deleteChannel({ id: 'agenda' }) } catch {}
  try {
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: ACTION_TYPE,
          actions: [
            { id: 'done', title: 'Tandai selesai' },
            { id: 'snooze', title: 'Tunda 10 menit' },
            { id: 'dismiss', title: 'Matikan alarm' },
          ],
        },
      ],
    })
  } catch (err) {
    console.error('Gagal mendaftarkan aksi notifikasi', err)
  }
  setupReady = true
}

async function exactAllowed(): Promise<boolean> {
  try {
    const setting = await LocalNotifications.checkExactNotificationSetting()
    return setting.exact_alarm === 'granted'
  } catch {
    return false
  }
}

async function scheduleNative(notes: Note[], options: ReminderOptions) {
  const alarms = collectAlarms(notes)
  const summaries = collectSummaries(notes, options)
  const all = [...alarms, ...summaries].sort((a, b) => a.at.getTime() - b.at.getTime())
  const key = JSON.stringify(
    all.map((a) => [a.id, a.at.getTime(), a.title, a.body, a.extra?.noteId, a.extra?.date]),
  )
  if (key === lastScheduledKey) return
  await ensureSetup()
  const pending = await LocalNotifications.getPending()
  if (pending.notifications.length > 0) {
    await LocalNotifications.cancel({
      notifications: pending.notifications.map((n) => ({ id: n.id })),
    })
  }
  // Batalkan bunyi alarm yang sudah dijadwalkan sebelumnya.
  if (isNativeAlarmSound()) {
    await Promise.all(scheduledSoundIds.map((id) => cancelAlarmSound(id))).catch(() => {})
    scheduledSoundIds = []
    localStorage.removeItem(SOUND_IDS_KEY)
  }
  if (all.length > 0) {
    const exact = await exactAllowed()
    await LocalNotifications.schedule({
      notifications: all.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        channelId: CHANNEL_ID,
        foreground: true,
        autoCancel: false,
        ...(a.extra ? { actionTypeId: ACTION_TYPE, extra: a.extra } : {}),
        isExactNotification: exact,
        schedule: { at: a.at, allowWhileIdle: true },
      })),
    })
    // Jadwalkan bunyi alarm sesuai mode (3 detik atau sampai dimatikan).
    if (isNativeAlarmSound()) {
      const mode = options.alarmMode === 'short' ? 'short' : 'untilDismissed'
      for (const a of all) {
        const idStr = String(a.id)
        await scheduleAlarmSound(idStr, a.at.getTime(), mode)
        scheduledSoundIds.push(idStr)
      }
      localStorage.setItem(SOUND_IDS_KEY, JSON.stringify(scheduledSoundIds))
    }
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
  const alarms = collectAlarms(notes, now)
  const summaries = collectSummaries(notes, webOptions, now)
  for (const a of [...alarms, ...summaries].sort((x, y) => x.at.getTime() - y.at.getTime())) {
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
export function scheduleAgendaReminders(notes: Note[], options: ReminderOptions = {}): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  webOptions = options
  if (isNative()) {
    scheduleChain = scheduleChain
      .then(() => scheduleNative(notes, options))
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
      await ensureSetup().catch(() => {})
      try {
        const exact = await LocalNotifications.checkExactNotificationSetting()
        if (exact.exact_alarm !== 'granted') {
          await LocalNotifications.changeExactNotificationSetting()
        }
      } catch {
        // Pengaturan alarm tepat tidak tersedia di perangkat ini.
      }
      // Minta izin alarm tepat untuk layanan bunyi (Android 12+).
      try {
        const { requestExactAlarmPermission } = await import('./alarmSound')
        await requestExactAlarmPermission()
      } catch {
        // Abaikan jika tidak tersedia.
      }
    }
    return state
  }
  if (typeof window === 'undefined' || !('Notification' in window)) return 'denied'
  const result = await Notification.requestPermission()
  return result === 'granted' ? 'granted' : result === 'denied' ? 'denied' : 'prompt'
}

/** Daftarkan aksi "Tandai selesai" dan "Tunda 10 menit" dari notifikasi alarm. */
export async function registerAlarmActionHandler(
  onDone: (extra: AlarmExtra) => void | Promise<void>,
): Promise<() => void> {
  if (!isNative()) return () => {}
  const handle = await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const extra = (event.notification as { extra?: Partial<AlarmExtra> } | undefined)?.extra
    if (event.actionId === 'done' && extra?.noteId && extra?.itemId && extra?.date) {
      void onDone({ noteId: String(extra.noteId), itemId: String(extra.itemId), date: String(extra.date) })
      void LocalNotifications.cancel({ notifications: [{ id: event.notification.id }] }).catch(() => {})
      void stopAlarmSound()
    } else if (event.actionId === 'snooze') {
      void scheduleSnooze(event.notification)
      void LocalNotifications.cancel({ notifications: [{ id: event.notification.id }] }).catch(() => {})
      void stopAlarmSound()
    } else if (event.actionId === 'dismiss') {
      void LocalNotifications.cancel({ notifications: [{ id: event.notification.id }] }).catch(() => {})
      void stopAlarmSound()
    }
  })
  return () => {
    void handle.remove()
  }
}

async function scheduleSnooze(notification: LocalNotificationSchema) {
  try {
    if ((await requestNativeDisplayPermission()) !== 'granted') return
    await ensureSetup()
    const extra = (notification as { extra?: AlarmExtra }).extra
    await LocalNotifications.schedule({
      notifications: [
        {
          id: alarmId(`snooze#${Date.now()}#${Math.random()}`),
          title: notification.title ?? 'Alarm agenda',
          body: notification.body ?? '',
          channelId: CHANNEL_ID,
          foreground: true,
          autoCancel: false,
          ...(extra ? { actionTypeId: ACTION_TYPE, extra } : {}),
          isExactNotification: await exactAllowed(),
          schedule: { at: new Date(Date.now() + SNOOZE_MS), allowWhileIdle: true },
        },
      ],
    })
  } catch (err) {
    console.error('Gagal menunda alarm', err)
  }
}

/** Kirim notifikasi alarm percobaan beberapa detik kemudian. */
export async function sendTestAlarm(): Promise<'sent' | 'denied' | 'error'> {
  try {
    const title = 'Tes alarm Noteku'
    const body = 'Alarm berfungsi di perangkat ini.'
    if (isNative()) {
      const state = await requestNativeDisplayPermission()
      if (state !== 'granted') return 'denied'
      await ensureSetup()
      await LocalNotifications.schedule({
        notifications: [
          {
            id: TEST_ALARM_ID,
            title,
            body,
            channelId: CHANNEL_ID,
            foreground: true,
            autoCancel: false,
            isExactNotification: await exactAllowed(),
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
