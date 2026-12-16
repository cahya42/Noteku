import type { AgendaColor, AgendaItem, AgendaRepeat } from '../types'

export const REPEAT_OPTIONS: { value: '' | AgendaRepeat; label: string }[] = [
  { value: '', label: 'Tidak berulang' },
  { value: 'daily', label: 'Harian' },
  { value: 'weekly', label: 'Mingguan' },
  { value: 'monthly', label: 'Bulanan' },
]

export const AGENDA_COLORS: { value: AgendaColor; label: string; hex: string }[] = [
  { value: 'indigo', label: 'Indigo', hex: '#6366f1' },
  { value: 'emerald', label: 'Hijau', hex: '#10b981' },
  { value: 'amber', label: 'Kuning', hex: '#f59e0b' },
  { value: 'rose', label: 'Merah muda', hex: '#f43f5e' },
  { value: 'sky', label: 'Biru', hex: '#0ea5e9' },
  { value: 'slate', label: 'Abu-abu', hex: '#94a3b8' },
]

export const WEEKDAY_LABELS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']

export function agendaColorHex(color?: AgendaColor): string {
  return AGENDA_COLORS.find((c) => c.value === color)?.hex ?? AGENDA_COLORS[0].hex
}

export function repeatLabel(repeat?: AgendaRepeat): string {
  switch (repeat) {
    case 'daily': return 'Harian'
    case 'weekly': return 'Mingguan'
    case 'monthly': return 'Bulanan'
    default: return ''
  }
}

export function repeatSummary(item: Pick<AgendaItem, 'repeat' | 'repeatEvery' | 'repeatDays' | 'repeatUntil'>): string {
  if (!item.repeat) return ''
  const every = Math.max(1, Math.round(item.repeatEvery ?? 1))
  const unit = item.repeat === 'daily' ? 'hari' : item.repeat === 'weekly' ? 'minggu' : 'bulan'
  let text = every > 1 ? `${repeatLabel(item.repeat)} tiap ${every} ${unit}` : repeatLabel(item.repeat)
  if (item.repeat === 'weekly' && item.repeatDays?.length) {
    text += ` (${item.repeatDays.slice().sort().map((d) => WEEKDAY_LABELS[d]).join(', ')})`
  }
  if (item.repeatUntil) text += ` s.d. ${item.repeatUntil}`
  return text
}

interface DateParts { y: number; m: number; d: number }

function parseDate(value: string): DateParts {
  const [y, m, d] = value.split('-').map(Number)
  return { y, m, d }
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function todayStr(): string {
  return toDateStr(new Date())
}

function dayNumber(y: number, m: number, d: number) {
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000)
}

function diffDays(from: string, to: string) {
  const a = parseDate(from)
  const b = parseDate(to)
  return dayNumber(b.y, b.m, b.d) - dayNumber(a.y, a.m, a.d)
}

export function addDaysStr(value: string, days: number): string {
  const p = parseDate(value)
  const t = new Date(Date.UTC(p.y, p.m - 1, p.d + days))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

export function weekdayOf(dateStr: string): number {
  const p = parseDate(dateStr)
  return new Date(p.y, p.m - 1, p.d).getDay()
}

/** Apakah item agenda muncul pada tanggal yyyy-mm-dd, termasuk pengulangannya. */
export function occursOnDate(
  item: Pick<AgendaItem, 'date' | 'repeat' | 'repeatEvery' | 'repeatDays' | 'repeatUntil'>,
  dateStr: string,
): boolean {
  if (!item.repeat) return item.date === dateStr
  if (dateStr < item.date) return false
  if (item.repeatUntil && dateStr > item.repeatUntil) return false
  const every = Math.max(1, Math.round(item.repeatEvery ?? 1))
  if (item.repeat === 'daily') {
    return diffDays(item.date, dateStr) % every === 0
  }
  if (item.repeat === 'weekly') {
    const days = item.repeatDays?.length ? item.repeatDays : [weekdayOf(item.date)]
    if (!days.includes(weekdayOf(dateStr))) return false
    const start = parseDate(item.date)
    const startSunday = dayNumber(start.y, start.m, start.d) - new Date(start.y, start.m - 1, start.d).getDay()
    const target = parseDate(dateStr)
    const weekIndex = Math.floor((dayNumber(target.y, target.m, target.d) - startSunday) / 7)
    return weekIndex >= 0 && weekIndex % every === 0
  }
  const start = parseDate(item.date)
  const target = parseDate(dateStr)
  const monthsDiff = (target.y - start.y) * 12 + (target.m - start.m)
  if (monthsDiff < 0 || monthsDiff % every !== 0) return false
  const lastDay = new Date(target.y, target.m, 0).getDate()
  return target.d === Math.min(start.d, lastDay)
}

/** Daftar tanggal kemunculan (yyyy-mm-dd) berurutan mulai fromDateStr. */
export function listOccurrenceDates(
  item: Pick<AgendaItem, 'date' | 'repeat' | 'repeatEvery' | 'repeatDays' | 'repeatUntil'>,
  fromDateStr: string,
  maxCount: number,
  maxDateStr = '9999-12-31',
): string[] {
  const out: string[] = []
  if (maxCount <= 0) return out
  const end = item.repeatUntil && item.repeatUntil < maxDateStr ? item.repeatUntil : maxDateStr
  if (!item.repeat) {
    if (item.date >= fromDateStr && item.date <= end) out.push(item.date)
    return out
  }
  let cur = fromDateStr > item.date ? fromDateStr : item.date
  let guard = 0
  while (out.length < maxCount && cur <= end && guard < 40000) {
    if (occursOnDate(item, cur)) out.push(cur)
    cur = addDaysStr(cur, 1)
    guard++
  }
  return out
}

/** Status selesai untuk satu kemunculan tanggal. Agenda berulang disimpan per tanggal. */
export function isDoneOn(item: Pick<AgendaItem, 'repeat' | 'done' | 'doneDates'>, dateStr: string): boolean {
  if (item.repeat) return Boolean(item.doneDates?.includes(dateStr))
  return Boolean(item.done)
}

/** Ubah status selesai hanya untuk kemunculan pada tanggal yang dipilih. */
export function toggleDoneOn(item: AgendaItem, dateStr: string): AgendaItem {
  if (!item.repeat) return { ...item, done: !item.done }
  const dates = new Set(item.doneDates ?? [])
  if (dates.has(dateStr)) dates.delete(dateStr)
  else dates.add(dateStr)
  return { ...item, doneDates: Array.from(dates).sort() }
}

/** Tandai selesai (tidak membatalkan bila sudah selesai). */
export function markDoneOn(item: AgendaItem, dateStr: string): AgendaItem {
  if (!item.repeat) return { ...item, done: true }
  const dates = new Set(item.doneDates ?? [])
  dates.add(dateStr)
  return { ...item, doneDates: Array.from(dates).sort() }
}
