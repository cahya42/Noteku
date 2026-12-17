import { useState } from 'react'
import { Plus, Trash2, CalendarDays, Bell, MapPin } from 'lucide-react'
import type { AgendaColor, AgendaItem, AgendaKind, AgendaRepeat } from '../types'
import { AGENDA_COLORS, REPEAT_OPTIONS, WEEKDAY_LABELS, agendaColorHex, isDoneOn, toggleDoneOn } from '../lib/agenda'

const ALARM_OPTIONS = [
  { value: '', label: 'Tanpa alarm' },
  { value: '0', label: 'Tepat waktu' },
  { value: '5', label: '5 menit sebelum' },
  { value: '10', label: '10 menit sebelum' },
  { value: '30', label: '30 menit sebelum' },
  { value: '60', label: '1 jam sebelum' },
  { value: '120', label: '2 jam sebelum' },
  { value: '1440', label: '1 hari sebelum' },
  { value: 'custom', label: 'Kustom…' },
]

const STANDARD_ALARM = ALARM_OPTIONS.map((o) => o.value).filter((v) => v && v !== 'custom')

const inputCls = 'rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50'
const inputSmCls = 'rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50'

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function alarmSelectValue(minutes?: number) {
  if (minutes == null) return ''
  return STANDARD_ALARM.includes(String(minutes)) ? String(minutes) : 'custom'
}

function ColorPicker({ value, onChange, small = false }: { value?: AgendaColor; onChange: (c: AgendaColor) => void; small?: boolean }) {
  const active = value ?? 'indigo'
  return (
    <div className="flex items-center gap-1">
      {AGENDA_COLORS.map((c) => (
        <button
          key={c.value}
          type="button"
          onClick={() => onChange(c.value)}
          aria-label={`Warna ${c.label}`}
          aria-pressed={active === c.value}
          title={c.label}
          className={`${small ? 'h-4 w-4' : 'h-5 w-5'} rounded-full border-2 ${active === c.value ? 'border-stone-700 dark:border-amber-50' : 'border-transparent'}`}
          style={{ backgroundColor: c.hex }}
        />
      ))}
    </div>
  )
}

function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (days: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {WEEKDAY_LABELS.map((label, idx) => {
        const on = value.includes(idx)
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onChange(on ? value.filter((d) => d !== idx) : [...value, idx].sort())}
            aria-pressed={on}
            className={`rounded-md px-1.5 py-0.5 text-[11px] ${on ? 'bg-indigo-500 text-white' : 'bg-slate-100 text-stone-600 dark:bg-slate-700 dark:text-stone-300'}`}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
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
  const [location, setLocation] = useState('')
  const [alarm, setAlarm] = useState('')
  const [customAlarm, setCustomAlarm] = useState('15')
  const [alarmTime, setAlarmTime] = useState('')
  const [repeat, setRepeat] = useState<'' | AgendaRepeat>('')
  const [repeatEvery, setRepeatEvery] = useState('1')
  const [repeatDays, setRepeatDays] = useState<number[]>([])
  const [repeatUntil, setRepeatUntil] = useState('')
  const [color, setColor] = useState<AgendaColor>('indigo')

  const add = () => {
    const t = text.trim()
    if (!t || !date) return
    const alarmMinutes = alarm === '' ? undefined : alarm === 'custom' ? Math.max(0, Math.round(Number(customAlarm) || 0)) : Number(alarm)
    const every = Math.max(1, Math.round(Number(repeatEvery) || 1))
    const item: AgendaItem = {
      id: crypto.randomUUID(),
      text: t,
      kind,
      date,
      color,
      ...(time ? { time } : {}),
      ...(location.trim() ? { location: location.trim() } : {}),
      ...(alarmMinutes != null ? { alarmMinutes } : {}),
      ...(alarmMinutes != null && !time && alarmTime ? { alarmTime } : {}),
      ...(repeat ? { repeat } : {}),
      ...(repeat && every > 1 ? { repeatEvery: every } : {}),
      ...(repeat === 'weekly' && repeatDays.length ? { repeatDays } : {}),
      ...(repeat && repeatUntil ? { repeatUntil } : {}),
      done: false,
    }
    onChange([...agenda, item])
    setText('')
    setTime('')
    setLocation('')
    setAlarm('')
    setCustomAlarm('15')
    setAlarmTime('')
    setRepeat('')
    setRepeatEvery('1')
    setRepeatDays([])
    setRepeatUntil('')
    setColor('indigo')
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

  const repeatUnit = repeat === 'daily' ? 'hari' : repeat === 'weekly' ? 'minggu' : 'bulan'

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/40">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
            placeholder="Tugas atau acara baru"
            className="min-w-40 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
          />
          <select value={kind} onChange={(e) => setKind(e.target.value as AgendaKind)} className={inputCls}>
            <option value="task">Tugas</option>
            <option value="event">Acara</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MapPin className="h-4 w-4 text-stone-400" />
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Tempat (opsional)"
            aria-label="Tempat"
            className="min-w-40 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays className="h-4 w-4 text-stone-400" />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} title="Tanggal" className={inputCls} />
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} title="Jam acara" className={inputCls} />
          <Bell className="h-4 w-4 text-stone-400" />
          <select value={alarm} onChange={(e) => setAlarm(e.target.value)} title="Alarm" className={inputCls}>
            {ALARM_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {alarm === 'custom' && (
            <input type="number" min={0} value={customAlarm} onChange={(e) => setCustomAlarm(e.target.value)} title="Menit sebelum" aria-label="Menit sebelum alarm" className={`${inputCls} w-20`} />
          )}
          {alarm !== '' && !time && (
            <label className="flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
              Jam alarm
              <input type="time" value={alarmTime} onChange={(e) => setAlarmTime(e.target.value)} aria-label="Jam alarm" className={inputCls} />
            </label>
          )}
          <ColorPicker value={color} onChange={setColor} />
          <button
            onClick={add}
            disabled={!text.trim() || !date}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-500 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> Tambah
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={repeat}
            onChange={(e) => { setRepeat(e.target.value as '' | AgendaRepeat); setRepeatEvery('1'); setRepeatDays([]); setRepeatUntil('') }}
            title="Pengulangan"
            aria-label="Pengulangan"
            className={inputCls}
          >
            {REPEAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {repeat && (
            <>
              <label className="flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
                Tiap
                <input type="number" min={1} value={repeatEvery} onChange={(e) => setRepeatEvery(e.target.value)} aria-label="Interval pengulangan" className={`${inputCls} w-16`} />
                {repeatUnit}
              </label>
              {repeat === 'weekly' && (
                <WeekdayPicker value={repeatDays} onChange={setRepeatDays} />
              )}
              <label className="flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
                Sampai
                <input type="date" value={repeatUntil} onChange={(e) => setRepeatUntil(e.target.value)} aria-label="Sampai tanggal" className={inputCls} />
              </label>
            </>
          )}
        </div>
      </div>

      {sorted.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-stone-400">Belum ada tugas atau acara.</p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((a) => {
            const done = isDoneOn(a, a.date)
            const alarmSel = alarmSelectValue(a.alarmMinutes)
            const itemRepeat = a.repeat ?? ''
            const itemEvery = Math.max(1, Math.round(a.repeatEvery ?? 1))
            return (
              <li key={a.id} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800" style={{ borderLeft: `4px solid ${agendaColorHex(a.color)}` }}>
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
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={a.text}
                        onChange={(e) => update(a.id, { text: e.target.value })}
                        className={`min-w-40 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm outline-none focus:border-slate-200 focus:bg-white dark:focus:border-slate-700 dark:focus:bg-slate-900 ${done ? 'line-through text-stone-400' : 'text-stone-800 dark:text-amber-50'}`}
                      />
                      <ColorPicker value={a.color} onChange={(c) => update(a.id, { color: c })} small />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                        {a.kind === 'task' ? 'Tugas' : 'Acara'}
                      </span>
                      <input type="date" value={a.date} onChange={(e) => update(a.id, { date: e.target.value })} title="Tanggal" className={inputSmCls} />
                      <input type="time" value={a.time || ''} onChange={(e) => update(a.id, { time: e.target.value || undefined })} title="Jam acara" className={inputSmCls} />
                      <input
                        value={a.location || ''}
                        onChange={(e) => update(a.id, { location: e.target.value || undefined })}
                        placeholder="Tempat"
                        title="Tempat"
                        aria-label="Tempat"
                        className={`${inputSmCls} min-w-28 flex-1`}
                      />
                      <select
                        value={alarmSel}
                        onChange={(e) => {
                          const v = e.target.value
                          if (!v) update(a.id, { alarmMinutes: undefined, alarmTime: undefined })
                          else if (v === 'custom') update(a.id, { alarmMinutes: a.alarmMinutes ?? 15 })
                          else update(a.id, { alarmMinutes: Number(v) })
                        }}
                        title="Alarm"
                        className={inputSmCls}
                      >
                        {ALARM_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                      {alarmSel === 'custom' && (
                        <input
                          type="number"
                          min={0}
                          value={a.alarmMinutes ?? 15}
                          onChange={(e) => update(a.id, { alarmMinutes: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                          title="Menit sebelum"
                          aria-label="Menit sebelum alarm"
                          className={`${inputSmCls} w-16`}
                        />
                      )}
                      {a.alarmMinutes != null && !a.time && (
                        <label className="flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
                          Jam alarm
                          <input type="time" value={a.alarmTime || ''} onChange={(e) => update(a.id, { alarmTime: e.target.value || undefined })} aria-label="Jam alarm" className={inputSmCls} />
                        </label>
                      )}
                      <select
                        value={itemRepeat}
                        onChange={(e) => {
                          const v = e.target.value as '' | AgendaRepeat
                          update(a.id, {
                            repeat: v || undefined,
                            repeatEvery: undefined,
                            repeatDays: undefined,
                            repeatUntil: undefined,
                          })
                        }}
                        title="Pengulangan"
                        aria-label="Pengulangan"
                        className={inputSmCls}
                      >
                        {REPEAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                      <button
                        onClick={() => remove(a.id)}
                        className="ml-auto rounded-lg p-1 text-stone-400 hover:text-red-500"
                        aria-label="Hapus"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {itemRepeat && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
                          Tiap
                          <input
                            type="number"
                            min={1}
                            value={itemEvery}
                            onChange={(e) => update(a.id, { repeatEvery: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
                            aria-label="Interval pengulangan"
                            className={`${inputSmCls} w-16`}
                          />
                          {itemRepeat === 'daily' ? 'hari' : itemRepeat === 'weekly' ? 'minggu' : 'bulan'}
                        </label>
                        {itemRepeat === 'weekly' && (
                          <WeekdayPicker value={a.repeatDays ?? []} onChange={(days) => update(a.id, { repeatDays: days.length ? days : undefined })} />
                        )}
                        <label className="flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
                          Sampai
                          <input
                            type="date"
                            value={a.repeatUntil || ''}
                            onChange={(e) => update(a.id, { repeatUntil: e.target.value || undefined })}
                            aria-label="Sampai tanggal"
                            className={inputSmCls}
                          />
                        </label>
                      </div>
                    )}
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
