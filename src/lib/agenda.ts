import type { AgendaItem, AgendaRepeat } from '../types'

export const REPEAT_OPTIONS: { value: '' | AgendaRepeat; label: string }[] = [
  { value: '', label: 'Tidak berulang' },
  { value: 'daily', label: 'Harian' },
  { value: 'weekly', label: 'Mingguan' },
  { value: 'monthly', label: 'Bulanan' },
]

export function repeatLabel(repeat?: AgendaRepeat): string {
  switch (repeat) {
    case 'daily': return 'Harian'
    case 'weekly': return 'Mingguan'
    case 'monthly': return 'Bulanan'
    default: return ''
  }
}

function parseDate(value: string) {
  const [y, m, d] = value.split('-').map(Number)
  return { y, m, d }
}

/** Apakah item agenda muncul pada tanggal yyyy-mm-dd, termasuk pengulangannya. */
export function occursOnDate(item: Pick<AgendaItem, 'date' | 'repeat'>, dateStr: string): boolean {
  if (!item.repeat) return item.date === dateStr
  if (dateStr < item.date) return false
  if (item.repeat === 'daily') return true
  const start = parseDate(item.date)
  const target = parseDate(dateStr)
  if (item.repeat === 'weekly') {
    const a = new Date(start.y, start.m - 1, start.d)
    const b = new Date(target.y, target.m - 1, target.d)
    return a.getDay() === b.getDay()
  }
  // Bulanan: tanggal sama, atau hari terakhir bulan bila tanggal awal tidak ada di bulan itu.
  const lastDay = new Date(target.y, target.m, 0).getDate()
  return target.d === Math.min(start.d, lastDay)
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
