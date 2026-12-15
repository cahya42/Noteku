import { useState } from 'react'
import { Plus, Trash2, CalendarDays, Bell } from 'lucide-react'
import type { AgendaItem, AgendaKind, AgendaRepeat } from '../types'
import { REPEAT_OPTIONS, isDoneOn, toggleDoneOn } from '../lib/agenda'

const ALARM_OPTIONS = [
  { value: '', label: 'Tanpa alarm' },
  { value: '0', label: 'Tepat waktu' },
  { value: '5', label: '5 menit sebelum' },
  { value: '10', label: '10 menit sebelum' },
  { value: '30', label: '30 menit sebelum' },
  { value: '60', label: '1 jam sebelum' },
]

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

interface Props {
  agenda: AgendaItem[]
  onChange: (next: AgendaItem[]) => void
}

export function AgendaEditor({ agenda, onChange }: Props) {
  const [text, setText] = useState('')
  const [kind, setKind] = useState<AgendaKind>('task')
  const [date, setDate] = useState(today())
  const [time, setTime] = useState('')
  const [alarm, setAlarm] = useState('')
  const [repeat, setRepeat] = useState<'' | AgendaRepeat>('')

  const add = () => {
    const t = text.trim()
    if (!t || !date) return
    const item: AgendaItem = {
      id: crypto.randomUUID(),
      text: t,
      kind,
      date,
      ...(time ? { time } : {}),
      ...(alarm ? { alarmMinutes: Number(alarm) } : {}),
      ...(repeat ? { repeat } : {}),
      done: false,
    }
    onChange([...agenda, item])
    setText('')
    setTime('')
    setAlarm('')
    setRepeat('')
  }

  const update = (id: string, patch: Partial<AgendaItem>) => {
    onChange(agenda.map((a) => (a.id === id ? { ...a, ...patch } : a)))
  }

  const remove = (id: string) => {
    onChange(agenda.filter((a) => a.id !== id))
  }

  const move = (id: string, dateStr: string) => {
    onChange(agenda.map((a) => (a.id === id ? toggleDoneOn(a, dateStr) : a)))
  }

  const sorted = [...agenda].sort((a, b) => {
    const da = `${a.date}T${a.time || '00:00'}`
    const db = `${b.date}T${b.time || '00:00'}`
    return da.localeCompare(db)
  })

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/40">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
            placeholder="Tugas atau acara baru"
            className="min-w-40 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
          />
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as AgendaKind)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
          >
            <option value="task">Tugas</option>
            <option value="event">Acara</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays className="h-4 w-4 text-stone-400" />
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
          />
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
          />
          <Bell className="h-4 w-4 text-stone-400" />
          <select
            value={alarm}
            onChange={(e) => setAlarm(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
          >
            {ALARM_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <select
            value={repeat}
            onChange={(e) => setRepeat(e.target.value as '' | AgendaRepeat)}
            title="Pengulangan alarm"
            aria-label="Pengulangan alarm"
            className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
          >
            {REPEAT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <button
            onClick={add}
            disabled={!text.trim() || !date}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-500 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> Tambah
          </button>
        </div>
      </div>

      {sorted.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-stone-400">Belum ada tugas atau acara.</p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((a) => {
            const done = isDoneOn(a, a.date)
            return (
            <li key={a.id} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
              <div className="flex items-start gap-3">
                {a.kind === 'task' && (
                  <input
                    type="checkbox"
                    checked={done}
                    onChange={() => move(a.id, a.date)}
                    className="mt-1 h-4 w-4"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-2">
                  <input
                    value={a.text}
                    onChange={(e) => update(a.id, { text: e.target.value })}
                    className={`w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm outline-none focus:border-slate-200 focus:bg-white dark:focus:border-slate-700 dark:focus:bg-slate-900 ${done ? 'line-through text-stone-400' : 'text-stone-800 dark:text-amber-50'}`}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                      {a.kind === 'task' ? 'Tugas' : 'Acara'}
                    </span>
                    <input
                      type="date"
                      value={a.date}
                      onChange={(e) => update(a.id, { date: e.target.value })}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
                    />
                    <input
                      type="time"
                      value={a.time || ''}
                      onChange={(e) => update(a.id, { time: e.target.value || undefined })}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
                    />
                    <select
                      value={a.alarmMinutes != null ? String(a.alarmMinutes) : ''}
                      onChange={(e) => update(a.id, { alarmMinutes: e.target.value ? Number(e.target.value) : undefined })}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
                    >
                      {ALARM_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    <select
                      value={a.repeat ?? ''}
                      onChange={(e) => update(a.id, { repeat: (e.target.value || undefined) as AgendaRepeat | undefined })}
                      title="Pengulangan alarm"
                      aria-label="Pengulangan alarm"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
                    >
                      {REPEAT_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    <select
                      value={a.kind}
                      onChange={(e) => update(a.id, { kind: e.target.value as AgendaKind })}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
                    >
                      <option value="task">Tugas</option>
                      <option value="event">Acara</option>
                    </select>
                    <button
                      onClick={() => remove(a.id)}
                      className="ml-auto rounded-lg p-1 text-stone-400 hover:text-red-500"
                      aria-label="Hapus"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
