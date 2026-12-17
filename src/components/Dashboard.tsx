import { useState, useMemo, useRef, useEffect } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import {
  Plus, Search, Moon, Sun, Upload, Download, FileText,
  AlertTriangle, Folder, Tag, X, Menu, UserRound, Cloud,
  LayoutGrid, Rows3, AlignJustify, ClipboardPaste, FileUp, Check, BarChart3, Bell, Lock, KeyRound, Archive, CalendarDays, ChevronLeft, ChevronRight, Trash2, Bookmark, Mic, MicOff, Pause, Play, Square,
} from 'lucide-react'
import { NoteCard } from './NoteCard'
import { QuickComposer } from './QuickComposer'
import type { AgendaItem, Attachment, Note, NoteColor } from '../types'
import { useVoiceRecorder } from '../hooks/useVoiceRecorder'
import type { ImportPayload } from '../lib/export'
import { useUIStore } from '../store/useStore'
import { exportJSON, readImportFile, noteToMarkdown } from '../lib/export'
import { sameOwner } from '../lib/owner'
import { importedTextToNote } from '../lib/importText'
import { loadTemplates, removeTemplate } from '../lib/templates'
import type { NoteLayout } from '../store/useStore'
import { financeEntries, financeDueItems } from './NoteMediaPanel'
import { scheduleAgendaReminders, getAlarmPermission, requestAlarmPermission, sendTestAlarm, getUpcomingAlarms } from '../lib/reminders'
import { occursOnDate, repeatSummary, isDoneOn, toggleDoneOn, agendaColorHex, addDaysStr, listOccurrenceDates, todayStr, weekdayOf, WEEKDAY_LABELS } from '../lib/agenda'
import type { AlarmPermission } from '../lib/reminders'
import type { GoogleSyncState } from '../hooks/useGoogleSync'

export type NoteSort = 'updated' | 'created' | 'title' | 'amount-desc' | 'amount-asc' | 'due'

const SORT_OPTIONS: { value: NoteSort; label: string }[] = [
  { value: 'updated', label: 'Terakhir diubah' },
  { value: 'created', label: 'Terbaru dibuat' },
  { value: 'title', label: 'Judul A-Z' },
  { value: 'amount-desc', label: 'Jumlah terbesar' },
  { value: 'amount-asc', label: 'Jumlah terkecil' },
  { value: 'due', label: 'Jatuh tempo terdekat' },
]

interface Props {
  notes: Note[]
  folders: string[]
  owner: string
  onSetOwner: (name: string) => void
  onCreate: () => void
  onCreateAudioNote: (attachment: Attachment) => Promise<void>
  onQuickCreate: (title: string, body: string, color: NoteColor, folder: string, pinned: boolean) => Promise<void>
  onOpen: (id: string) => void
  onPin: (id: string, pinned: boolean) => void
  onArchive: (id: string, archived: boolean) => void
  pinConfigured: boolean
  onOpenPinSetup: () => void
  onOpenPinChange: () => void
  onLockNow: () => void
  onDelete: (id: string) => void
  onMoveNote: (id: string, folder: string) => void
  onAddFolder: (name: string) => void
  onRenameFolder: (from: string, to: string) => void
  onDeleteFolder: (name: string) => void
  onImport: (payload: ImportPayload) => Promise<string>
  onImportText: (title: string, html: string, folder: string) => Promise<void>
  onSaveNote: (note: Note) => Promise<void>
  google: GoogleSyncState
}

export function Dashboard({
  notes, folders, owner, onSetOwner, onCreate, onCreateAudioNote, onQuickCreate, onOpen, onPin, onArchive, pinConfigured, onOpenPinSetup, onOpenPinChange, onLockNow, onDelete, onMoveNote, onAddFolder,
  onRenameFolder, onDeleteFolder, onImport, onImportText, onSaveNote, google,
}: Props) {
  const layout = useUIStore((s) => s.layout)
  const setLayout = useUIStore((s) => s.setLayout)
  const [reportOpen, setReportOpen] = useState(false)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [calendarView, setCalendarView] = useState<'month' | 'week'>('month')
  const [alarmPermission, setAlarmPermission] = useState<AlarmPermission | null>(null)
  const [calendarMonth, setCalendarMonth] = useState(() => new Date())
  const [selectedDate, setSelectedDate] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })
  const [reportPeriod, setReportPeriod] = useState<'mingguan' | 'bulanan' | 'tahunan'>('bulanan')
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importTitle, setImportTitle] = useState('')
  const [importFolder, setImportFolder] = useState('')
  const [importBusy, setImportBusy] = useState(false)
  const importTextRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [folderFilter, setFolderFilter] = useState<string | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [sort, setSort] = useState<NoteSort>('updated')
  const [menuOpen, setMenuOpen] = useState(false)
  const [templateOpen, setTemplateOpen] = useState(false)
  const [tplList, setTplList] = useState(() => loadTemplates())
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const clearSelection = () => { setSelected(new Set()); setSelectMode(false) }
  const [ownerOpen, setOwnerOpen] = useState(false)
  const [ownerDraft, setOwnerDraft] = useState(owner)
  const [pending, setPending] = useState<{ payload: ImportPayload; fileName: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const newFolderInputRef = useRef<HTMLInputElement>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const keepFileRef = useRef<HTMLInputElement>(null)
  const dark = useUIStore((s) => s.dark)
  const toggleDark = useUIStore((s) => s.toggleDark)
  const summaryEnabled = useUIStore((s) => s.summaryEnabled)
  const setSummaryEnabled = useUIStore((s) => s.setSummaryEnabled)
  const summaryTime = useUIStore((s) => s.summaryTime)
  const setSummaryTime = useUIStore((s) => s.setSummaryTime)
  useEffect(() => {
    const onBack = () => {
      if (calendarOpen) { setCalendarOpen(false); return }
      if (importOpen) { setImportOpen(false); return }
      if (templateOpen) { setTemplateOpen(false); return }
      if (ownerOpen) { setOwnerOpen(false); return }
      if (reportOpen) { setReportOpen(false); return }
      if (menuOpen) { setMenuOpen(false); return }
      if (newFolderOpen) { setNewFolderOpen(false); return }
      if (pending) { setPending(null); return }
      if (Capacitor.isNativePlatform()) void CapacitorApp.exitApp()
    }
    window.addEventListener('noteku:back', onBack)
    return () => window.removeEventListener('noteku:back', onBack)
  }, [calendarOpen, importOpen, ownerOpen, reportOpen, menuOpen, newFolderOpen, pending])

  const [alarmMode, setAlarmMode] = useState<'short' | 'untilDismissed'>(() => (localStorage.getItem('noteku-alarm-mode') === 'short' ? 'short' : 'untilDismissed'))
  useEffect(() => { localStorage.setItem('noteku-alarm-mode', alarmMode) }, [alarmMode])
  const reminderOptions = useMemo(() => ({ summaryEnabled, summaryTime, alarmMode }), [summaryEnabled, summaryTime, alarmMode])
  useEffect(() => { void scheduleAgendaReminders(notes, reminderOptions) }, [notes, reminderOptions])
  useEffect(() => {
    const refreshPermission = () => {
      void getAlarmPermission().then(setAlarmPermission).catch(() => setAlarmPermission('prompt'))
    }
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      refreshPermission()
      void scheduleAgendaReminders(notes, reminderOptions)
    }
    refreshPermission()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    // Perpanjang jadwal alarm berulang secara berkala selama aplikasi terbuka.
    const timer = window.setInterval(() => { void scheduleAgendaReminders(notes, reminderOptions) }, 6 * 60 * 60 * 1000)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      window.clearInterval(timer)
    }
  }, [notes, reminderOptions])
  const allTags = useMemo(() => {
    const set = new Set<string>()
    notes.forEach((n) => {
      if (showArchived || !n.archived) n.tags.forEach((t) => set.add(t))
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [notes, showArchived])
  const activeTag = tagFilter && allTags.includes(tagFilter) ? tagFilter : null

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>()
    folders.forEach((name) => counts.set(name, 0))
    notes.forEach((n) => {
      const name = (n.folder ?? '').trim()
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
    })
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  }, [notes, folders])

  const filtered = useMemo(() => {
    let list = showArchived ? notes : notes.filter((n) => !n.archived)
    if (query.trim()) {
      const q = query.toLowerCase()
      const plain = (html: string) => html.replace(/<[^>]*>/g, ' ')
      list = list.filter((n) =>
        n.title.toLowerCase().includes(q) ||
        plain(n.contentHtml || '').toLowerCase().includes(q) ||
        (n.folder ?? '').toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q)) ||
        (n.finance?.title ?? '').toLowerCase().includes(q) ||
        (n.finance?.category ?? '').toLowerCase().includes(q) ||
        (n.finance?.merchant ?? '').toLowerCase().includes(q) ||
        financeEntries(n.finance).some((e) =>
          e.note.toLowerCase().includes(q) || e.category.toLowerCase().includes(q) || e.merchant.toLowerCase().includes(q) ||
          String(e.amount).includes(q.replace(/[^0-9]/g, ''))
        ) ||
        (n.finance && String(n.finance.amount).includes(q.replace(/[^0-9]/g, '')))
      )
    }
    if (activeTag) list = list.filter((n) => n.tags.includes(activeTag))
    if (folderFilter) list = list.filter((n) => (n.folder ?? '').trim() === folderFilter)
    const amountOf = (n: Note) => financeEntries(n.finance).reduce((s, e) => s + (e.type === 'income' ? (e.amount || 0) : -(e.amount || 0)), 0)
    const dueOf = (n: Note) => {
      const d = financeDueItems(n.finance)[0]?.entry.dueDate
      return d ? new Date(`${d}T00:00:00`).getTime() : Number.MAX_SAFE_INTEGER
    }
    const sorted = [...list].sort((a, b) => {
      const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)
      if (pinDiff !== 0) return pinDiff
      switch (sort) {
        case 'created': return b.createdAt - a.createdAt
        case 'title': return (a.title || 'Tanpa judul').localeCompare(b.title || 'Tanpa judul')
        case 'amount-desc': return Math.abs(amountOf(b)) - Math.abs(amountOf(a)) || b.updatedAt - a.updatedAt
        case 'amount-asc': return Math.abs(amountOf(a)) - Math.abs(amountOf(b)) || b.updatedAt - a.updatedAt
        case 'due': return dueOf(a) - dueOf(b) || b.updatedAt - a.updatedAt
        default: return b.updatedAt - a.updatedAt
      }
    })
    return sorted
  }, [notes, query, activeTag, folderFilter, showArchived, sort])

  const pinned = filtered.filter((n) => n.pinned)
  const others = filtered.filter((n) => !n.pinned)

  const differentOwner = pending
    ? Boolean(pending.payload.owner) && !sameOwner(pending.payload.owner, owner)
    : false

  const onFolderDragOver = (e: React.DragEvent, name: string) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDragOverFolder(name)
  }

  const onFolderDrop = (e: React.DragEvent, name: string) => {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/plain')
    setDragOverFolder(null)
    if (id) onMoveNote(id, name)
  }

  const archivedCount = notes.filter((n) => n.archived).length
  const dueSoonNotes = useMemo(() => notes.filter((n) => !n.archived && financeDueItems(n.finance).length > 0), [notes])
  const allAgenda = useMemo(() => notes.flatMap((n) => (n.agenda ?? []).map((a) => ({ ...a, noteTitle: n.title || 'Tanpa judul', noteId: n.id }))), [notes])
  const selectedAgenda = useMemo(
    () =>
      allAgenda
        .filter((a) => occursOnDate(a, selectedDate))
        .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99')),
    [allAgenda, selectedDate],
  )

  const toggleAgendaDone = (noteId: string, itemId: string, dateStr: string) => {
    const note = notes.find((n) => n.id === noteId)
    if (!note) return
    const agenda = (note.agenda ?? []).map((it) => (it.id === itemId ? toggleDoneOn(it, dateStr) : it))
    void onSaveNote({ ...note, agenda })
  }

  const updateAgendaItem = (noteId: string, itemId: string, patch: Partial<AgendaItem>) => {
    const note = notes.find((n) => n.id === noteId)
    if (!note) return
    const agenda = (note.agenda ?? []).map((it) => (it.id === itemId ? { ...it, ...patch } : it))
    void onSaveNote({ ...note, agenda })
  }

  const deleteAgendaItem = (noteId: string, itemId: string) => {
    const note = notes.find((n) => n.id === noteId)
    if (!note) return
    const agenda = (note.agenda ?? []).filter((it) => it.id !== itemId)
    void onSaveNote({ ...note, agenda })
  }

  const weekDates = useMemo(() => {
    const base = new Date(`${selectedDate}T12:00:00`)
    const start = addDaysStr(selectedDate, -base.getDay())
    return Array.from({ length: 7 }, (_, i) => addDaysStr(start, i))
  }, [selectedDate])

  const monthYearOptions = useMemo(() => {
    const cy = new Date().getFullYear()
    const set = new Set<number>()
    for (let y = cy - 3; y <= cy + 4; y++) set.add(y)
    set.add(calendarMonth.getFullYear())
    return Array.from(set).sort((a, b) => a - b)
  }, [calendarMonth])

  const upcomingAgenda = useMemo(() => {
    const today = todayStr()
    const list: (AgendaItem & { noteId: string; noteTitle: string; nextDate: string })[] = []
    for (const n of notes) {
      if (n.archived) continue
      for (const item of n.agenda ?? []) {
        const dates = listOccurrenceDates(item, today, 1)
        if (dates.length > 0) {
          list.push({ ...item, noteId: n.id, noteTitle: n.title || 'Tanpa judul', nextDate: dates[0] })
        }
      }
    }
    return list
      .sort((a, b) => `${a.nextDate}T${a.time || '00:00'}`.localeCompare(`${b.nextDate}T${b.time || '00:00'}`))
      .slice(0, 8)
  }, [notes])

  const upcomingAlarms = useMemo(() => (calendarOpen ? getUpcomingAlarms(notes, 5) : []), [calendarOpen, notes])
  const todayDate = todayStr()
  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear()
    const month = calendarMonth.getMonth()
    const firstDay = new Date(year, month, 1).getDay()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const cells: (number | null)[] = []
    for (let i = 0; i < firstDay; i++) cells.push(null)
    for (let d = 1; d <= daysInMonth; d++) cells.push(d)
    while (cells.length % 7 !== 0) cells.push(null)
    return cells
  }, [calendarMonth])

  const money = (v: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(v)

  const report = useMemo(() => {
    const now = new Date()
    const start = new Date(now)
    let end: Date
    let periodLabel = ''
    const fmtDate = (d: Date) => d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
    if (reportPeriod === 'mingguan') {
      const day = (now.getDay() + 6) % 7
      start.setDate(now.getDate() - day)
      start.setHours(0, 0, 0, 0)
      end = new Date(start)
      end.setDate(start.getDate() + 7)
      periodLabel = `${fmtDate(start)} – ${fmtDate(new Date(end.getTime() - 86400000))}`
    } else if (reportPeriod === 'bulanan') {
      start.setDate(1)
      start.setHours(0, 0, 0, 0)
      end = new Date(start)
      end.setMonth(start.getMonth() + 1)
      periodLabel = start.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
    } else {
      start.setMonth(0, 1)
      start.setHours(0, 0, 0, 0)
      end = new Date(start)
      end.setFullYear(start.getFullYear() + 1)
      periodLabel = String(start.getFullYear())
    }
    const items = notes.flatMap((n) => financeEntries(n.finance)
      .filter((e) => e.date)
      .map((e) => ({ note: n, entry: e, date: new Date(`${e.date}T00:00:00`) }))
      .filter(({ date }) => date >= start && date < end))
      .sort((a, b) => b.date.getTime() - a.date.getTime())
    const income = items.filter(({ entry }) => entry.type === 'income').reduce((s, { entry }) => s + (entry.amount || 0), 0)
    const expense = items.filter(({ entry }) => entry.type === 'expense').reduce((s, { entry }) => s + (entry.amount || 0), 0)
    return { items, income, expense, count: items.length, periodLabel }
  }, [notes, reportPeriod])

  const handleAddFolder = () => {
    setNewFolderName('')
    setNewFolderOpen(true)
    requestAnimationFrame(() => newFolderInputRef.current?.focus())
  }

  const confirmAddFolder = () => {
    const name = newFolderName.trim()
    if (!name) return
    onAddFolder(name)
    setNewFolderOpen(false)
    setNewFolderName('')
    setNotice(`Folder "${name}" ditambahkan.`)
  }

  const { recording, paused, busy: recordBusy, start: startRecord, stop: stopRecord, pause: pauseRecord, resume: resumeRecord } = useVoiceRecorder()

  const showRecordError = (e: unknown) => {
    const err = e as { message?: string; name?: string } | null
    const msg = err?.message || ''
    if (msg.includes('permission_denied')) {
      setError('Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan aplikasi.')
    } else if (msg.includes('unsupported_media')) {
      setError('Perangkat tidak mendukung rekam suara. Perbarui Android System WebView.')
    } else if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError' || err?.name === 'SecurityError') {
      setError('Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan aplikasi.')
    } else if (msg) {
      setError('Gagal mengakses mikrofon: ' + msg)
    } else {
      setError('Gagal mengakses mikrofon.')
    }
  }

  const handleRecord = async () => {
    setError(null)
    try {
      if (recording) {
        const attachment = await stopRecord()
        if (attachment) await onCreateAudioNote(attachment)
      } else {
        await startRecord()
      }
    } catch (e) {
      showRecordError(e)
    }
  }

  const handleStopRecord = async () => {
    setError(null)
    try {
      const attachment = await stopRecord()
      if (attachment) await onCreateAudioNote(attachment)
    } catch (e) {
      showRecordError(e)
    }
  }

  const handlePauseResume = async () => {
    setError(null)
    try {
      if (paused) await resumeRecord()
      else await pauseRecord()
    } catch (e) {
      showRecordError(e)
    }
  }

  const handleSaveOwner = () => {
    onSetOwner(ownerDraft.trim())
    setOwnerOpen(false)
    setNotice(ownerDraft.trim() ? `Profil perangkat: ${ownerDraft.trim()}` : 'Label pemilik dikosongkan.')
  }

  const handlePickFile = () => {
    setMenuOpen(false)
    setNotice(null)
    setError(null)
    fileRef.current?.click()
  }

  const handlePickKeep = () => {
    setMenuOpen(false)
    setNotice(null)
    setError(null)
    keepFileRef.current?.click()
  }

  const handleKeepFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      const text = await file.text()
      const { parseKeepFile } = await import('../lib/importKeep')
      const notes = parseKeepFile(text, file.name)
      let count = 0
      for (const n of notes) {
        await onImportText(n.title, n.html, '')
        count++
      }
      setNotice(`${count} catatan dari Google Keep berhasil diimpor.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impor Google Keep gagal.')
    } finally {
      setBusy(false)
    }
  }

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    try {
      const payload = await readImportFile(file)
      setPending({ payload, fileName: file.name })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File tidak dapat dibaca.')
    }
  }

  const confirmImport = async () => {
    if (!pending) return
    setBusy(true)
    try {
      const message = await onImport(pending.payload)
      setPending(null)
      setNotice(message)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impor gagal.')
    } finally {
      setBusy(false)
    }
  }

  const handleTextFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const note = importedTextToNote(text, file.name)
      setImportTitle(note.title)
      setImportText(text)
      setNotice(`File "${file.name}" siap. Periksa isi, lalu klik Simpan catatan.`)
    } catch {
      setError('File tidak dapat dibaca.')
    }
  }

  const submitImportText = async () => {
    if (!importText.trim() || importBusy) return
    setImportBusy(true)
    try {
      const auto = importedTextToNote(importText)
      await onImportText(importTitle.trim() || auto.title, auto.html, importFolder.trim())
      setImportText('')
      setImportTitle('')
      setImportFolder('')
      setImportOpen(false)
      setNotice('Catatan dari luar sudah disimpan dengan format rapi.')
    } catch {
      setError('Simpan catatan gagal.')
    } finally { setImportBusy(false) }
  }

  const handleExport = () => {
    setMenuOpen(false)
    void exportJSON(notes, owner, folders)
    setNotice(owner ? `File JSON berisi label “${owner}”.` : 'File JSON diunduh tanpa label pemilik.')
  }

  const handleExportMd = () => {
    const md = notes.map(noteToMarkdown).join('\n---\n\n')
    const blob = new Blob([md], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `noteku-${Date.now()}.md`
    a.click()
    URL.revokeObjectURL(url)
    setMenuOpen(false)
  }

  return (
    <div className='min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-stone-900 dark:via-amber-950 dark:to-stone-900'>
      <header className='sticky top-0 z-10 border-b border-slate-200/70 bg-white/85 shadow-sm backdrop-blur-md dark:border-slate-700/70 dark:bg-slate-900/85'>
        <div className='mx-auto flex max-w-6xl items-center gap-2 px-3 py-2 sm:px-4 sm:py-3'>
          <div className='relative shrink-0'>
            <button
              onClick={() => setMenuOpen((open) => !open)}
              title='Menu utama'
              aria-label='Menu utama'
              aria-expanded={menuOpen}
              className='rounded-lg p-2 text-stone-700 hover:bg-slate-100 dark:text-amber-50 dark:hover:bg-slate-800'
            >
              <Menu className='h-5 w-5' />
            </button>
            {menuOpen && (
              <>
                <div className='fixed inset-0 z-20' onClick={() => setMenuOpen(false)} />
                <div className='absolute left-0 top-full z-30 mt-1 max-h-[80vh] w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-stone-800'>
                  <p className='px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-stone-400'>Tampilan catatan</p>
                  {([['tiles', 'Ubin', LayoutGrid], ['list', 'Memanjang', Rows3], ['compact', 'Kompak', AlignJustify]] as const).map(([value, label, Icon]) => (
                    <button key={value} onClick={() => { setLayout(value as NoteLayout); setMenuOpen(false) }} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                      <Icon className='h-4 w-4 shrink-0' /> <span className='flex-1'>{label}</span>
                      {layout === value && <Check className='h-4 w-4 text-indigo-500' />}
                    </button>
                  ))}
                  <div className='my-1 border-t border-stone-100 dark:border-stone-700' />
                  <p className='px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400'>Urutkan catatan</p>
                  <select
                    value={sort}
                    onChange={(e) => { setSort(e.target.value as NoteSort); setMenuOpen(false) }}
                    aria-label='Urutan catatan'
                    className='mb-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-stone-700 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-100'
                  >
                    {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <div className='my-1 border-t border-stone-100 dark:border-stone-700' />
                  <button onClick={() => { setMenuOpen(false); setCalendarOpen(true); void getAlarmPermission().then(setAlarmPermission).catch(() => setAlarmPermission('prompt')) }} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    <CalendarDays className='h-4 w-4 shrink-0' /> Kalender agenda
                  </button>
                  <div className='my-1 border-t border-stone-100 dark:border-stone-700' />
                  <p className='px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400'>Alarm agenda</p>
                  <button onClick={() => setAlarmMode((m) => (m === 'short' ? 'untilDismissed' : 'short'))} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    <Bell className='h-4 w-4 shrink-0' /> Mode: {alarmMode === 'short' ? '3 detik' : 'sampai dimatikan'}
                  </button>
                  <p className='px-3 pb-2 pt-1 text-xs leading-snug text-stone-400'>Notifikasi tetap tampil sampai dimatikan. Bunyi panjang butuh pengaturan sistem.</p>
                  <button onClick={() => setShowArchived((v) => !v)} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    <Archive className='h-4 w-4 shrink-0' /> <span className='flex-1'>{showArchived ? 'Sembunyikan arsip' : 'Tampilkan arsip'}</span>
                    {archivedCount > 0 && <span className='rounded-full bg-indigo-500 px-1.5 text-[11px] text-white'>{archivedCount}</span>}
                  </button>
                  <button onClick={toggleDark} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    {dark ? <Sun className='h-4 w-4 shrink-0' /> : <Moon className='h-4 w-4 shrink-0' />} {dark ? 'Tema terang' : 'Tema gelap'}
                  </button>
                  <button onClick={() => { setMenuOpen(false); setOwnerDraft(owner); setOwnerOpen(true) }} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    <UserRound className='h-4 w-4 shrink-0' /> <span className='min-w-0 flex-1 truncate'>Profil: {owner || 'belum diatur'}</span>
                  </button>
                  <div className='my-1 border-t border-stone-100 dark:border-stone-700' />
                  <p className='px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400'>Sinkron antar perangkat</p>
                  {!google.configured ? (
                    <p className='px-3 pb-2 pt-1 text-xs leading-snug text-stone-400'>Sinkron Google belum diatur. Isi VITE_GOOGLE_CLIENT_ID lalu build ulang aplikasi.</p>
                  ) : google.email ? (
                    <div className='px-3 pb-1'>
                      <div className='flex items-center gap-2 text-sm text-stone-700 dark:text-amber-100'>
                        <Cloud className='h-4 w-4 shrink-0 text-emerald-500' />
                        <span className='min-w-0 flex-1 truncate'>{google.email}</span>
                      </div>
                      <p className='mt-1 text-xs leading-snug text-stone-400'>
                        {google.status === 'syncing'
                          ? 'Menyinkronkan…'
                          : google.status === 'error'
                            ? (google.error ?? 'Sinkron gagal.')
                            : google.lastSync
                              ? `Tersinkron ${new Date(google.lastSync).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}`
                              : 'Siap sinkron.'}
                      </p>
                      <div className='mt-2 flex flex-wrap gap-2'>
                        {google.status === 'error' && google.error?.includes('Masuk lagi') && (
                          <button onClick={google.onSignIn} className='rounded-lg bg-indigo-500 px-2 py-1.5 text-xs font-medium text-white hover:bg-indigo-600'>Masuk lagi</button>
                        )}
                        <button onClick={google.onSyncNow} disabled={google.status === 'syncing'} className='flex-1 rounded-lg border border-stone-200 px-2 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-stone-600 dark:text-amber-100 dark:hover:bg-stone-700'>Sinkron sekarang</button>
                        <button onClick={google.onSignOut} className='rounded-lg border border-stone-200 px-2 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-600 dark:text-amber-100 dark:hover:bg-stone-700'>Keluar</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button onClick={google.onSignIn} disabled={google.status === 'syncing'} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 disabled:opacity-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                        <Cloud className='h-4 w-4 shrink-0' /> {google.status === 'syncing' ? 'Membuka Google…' : 'Masuk dengan Google'}
                      </button>
                      {google.status === 'error' && google.error && (
                        <p className='px-3 pb-2 text-xs leading-snug text-red-600 dark:text-red-400'>{google.error}</p>
                      )}
                      <p className='px-3 pb-2 pt-1 text-xs leading-snug text-stone-400'>Catatan disimpan ke Google Drive dan digabung otomatis antar perangkat.</p>
                    </>
                  )}
                  <div className='my-1 border-t border-stone-100 dark:border-stone-700' />
                  <button onClick={() => { setMenuOpen(false); setSelectMode((v) => !v); setSelected(new Set()) }} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    <Check className='h-4 w-4 shrink-0' /> {selectMode ? 'Selesai pilih' : 'Pilih banyak catatan'}
                  </button>
                  <div className='my-1 border-t border-stone-100 dark:border-stone-700' />
                  <p className='px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400'>Cadangan manual</p>
                  <button onClick={handlePickFile} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    <Upload className='h-4 w-4 shrink-0' /> Impor / gabung JSON
                  </button>
                  <button onClick={handleExport} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    <Download className='h-4 w-4 shrink-0' /> Ekspor JSON untuk sinkron
                  </button>
                  <p className='px-3 pb-2 pt-1 text-xs leading-snug text-stone-400'>Di perangkat lain, pilih “Impor / gabung JSON”. Catatan terbaru tetap dipakai.</p>
                  <div className='my-1 border-t border-stone-100 dark:border-stone-700' />
                  <p className='px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400'>Dari luar aplikasi</p>
                  <button onClick={() => { setMenuOpen(false); setImportOpen(true) }} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    <ClipboardPaste className='h-4 w-4 shrink-0' /> Tempel tulisan / pilih file
                  </button>
                  <button onClick={handlePickKeep} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    <Download className='h-4 w-4 shrink-0' /> Impor dari Google Keep
                  </button>
                  <p className='px-3 pb-2 pt-1 text-xs leading-snug text-stone-400'>Pilih file ekspor Google Keep (JSON atau HTML dari Google Takeout).</p>
                                      <button onClick={() => { setMenuOpen(false); setTplList(loadTemplates()); setTemplateOpen(true) }} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    <Bookmark className='h-4 w-4 shrink-0' /> Catatan dari template
                  </button>
                  <div className='my-1 border-t border-stone-100 dark:border-stone-700' />
                  <p className='px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400'>Keuangan</p>
                  <button onClick={() => { setMenuOpen(false); setReportOpen(true) }} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    <BarChart3 className='h-4 w-4 shrink-0' /> Laporan keuangan
                  </button>
                  <div className='my-1 border-t border-stone-100 dark:border-stone-700' />
                  <p className='px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400'>Keamanan</p>
                  {pinConfigured ? (
                    <>
                      <button onClick={() => { setMenuOpen(false); onOpenPinChange() }} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                        <KeyRound className='h-4 w-4 shrink-0' /> Ganti PIN aplikasi
                      </button>
                      <button onClick={() => { setMenuOpen(false); onLockNow() }} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                        <Lock className='h-4 w-4 shrink-0' /> Kunci sekarang
                      </button>
                    </>
                  ) : (
                    <button onClick={() => { setMenuOpen(false); onOpenPinSetup() }} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                      <Lock className='h-4 w-4 shrink-0' /> Buat PIN aplikasi
                    </button>
                  )}
                  <div className='my-1 border-t border-stone-100 dark:border-stone-700' />
                  <p className='px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400'>Cadangan</p>
                  <button onClick={handleExportMd} className='flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'>
                    <FileText className='h-4 w-4 shrink-0' /> Unduh Markdown (baca saja)
                  </button>
                  <input ref={fileRef} type='file' accept='application/json,.json' className='hidden' onChange={handleFile} />
                  <input ref={keepFileRef} type='file' accept='application/json,.json,text/html,.html' className='hidden' onChange={handleKeepFile} />
                </div>
              </>
            )}
          </div>
          <h1 className='truncate text-lg font-bold sm:text-xl'>Noteku</h1>
          <button
            onClick={() => void (recording ? handleStopRecord() : handleRecord())}
            disabled={recordBusy}
            aria-label={recording ? 'Stop rekam suara' : 'Rekam suara'}
            title={recording ? 'Stop rekam suara' : 'Rekam suara'}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-medium disabled:opacity-50 ${recording ? 'bg-red-500 text-white hover:bg-red-600' : 'bg-slate-100 text-stone-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-amber-50 dark:hover:bg-slate-700'}`}
          >
            {recording ? <MicOff className='h-4 w-4' /> : <Mic className='h-4 w-4' />}
          </button>
          <div className='min-w-0 flex-1' />
          {owner.trim() && (
            <button
              onClick={() => { setOwnerDraft(owner); setOwnerOpen(true) }}
              title={`Profil: ${owner}`}
              className='inline-flex min-w-0 shrink items-center gap-1.5 rounded-full bg-slate-100 py-1 pl-1 pr-2.5 text-xs font-medium text-stone-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-amber-50 dark:hover:bg-slate-700'
            >
              <span className='flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white'>
                <UserRound className='h-3.5 w-3.5' />
              </span>
              <span className='max-w-[5.5rem] truncate sm:max-w-[12rem]'>{owner.trim()}</span>
            </button>
          )}
        </div>
        {recording && (
          <div className='mx-auto flex max-w-6xl items-center gap-2 border-t border-slate-200/70 px-3 py-2 dark:border-slate-700/70 sm:px-4'>
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full bg-red-500 ${paused ? 'opacity-40' : 'animate-pulse'}`} />
            <span className='flex-1 text-sm font-medium text-stone-700 dark:text-amber-50'>{paused ? 'Rekaman dijeda' : 'Merekam suara…'}</span>
            <button
              onClick={() => void handlePauseResume()}
              disabled={recordBusy}
              aria-label={paused ? 'Lanjutkan rekaman' : 'Jeda rekaman'}
              className='inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-slate-200 disabled:opacity-50 dark:bg-slate-800 dark:text-amber-50 dark:hover:bg-slate-700'
            >
              {paused ? <Play className='h-4 w-4' /> : <Pause className='h-4 w-4' />}
              {paused ? 'Lanjut' : 'Jeda'}
            </button>
            <button
              onClick={() => void handleStopRecord()}
              disabled={recordBusy}
              aria-label='Stop rekaman'
              className='inline-flex items-center gap-1.5 rounded-xl bg-red-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-600 disabled:opacity-50'
            >
              <Square className='h-4 w-4' />
              Stop
            </button>
          </div>
        )}
      </header>
            

      <main className='mx-auto max-w-6xl px-4 py-6'>
        {error && (
          <div className='mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200' role='alert'>
            <AlertTriangle className='mt-0.5 h-4 w-4 shrink-0' />
            <span className='flex-1'>{error}</span>
            <button onClick={() => setError(null)} aria-label='Tutup pesan' className='shrink-0'><X className='h-4 w-4' /></button>
          </div>
        )}
        {notice && !error && (
          <div className='mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200' role='status'>
            <span className='flex-1'>{notice}</span>
            <button onClick={() => setNotice(null)} aria-label='Tutup pesan' className='shrink-0'><X className='h-4 w-4' /></button>
          </div>
        )}

        <div className='mb-6'>
          <QuickComposer folders={folders} onCreate={onQuickCreate} />
        </div>

        <div className='mb-6 flex flex-wrap items-center gap-2'>
          <Folder className='h-4 w-4 shrink-0 text-stone-400' />
          {folderCounts.length === 0 ? (
            <span className='text-sm text-stone-500 dark:text-stone-400'>Belum ada folder.</span>
          ) : (
            <>
              <button
                onClick={() => setFolderFilter(null)}
                onDragOver={(e) => onFolderDragOver(e, '')}
                onDragLeave={() => setDragOverFolder(null)}
                onDrop={(e) => onFolderDrop(e, '')}
                className={`rounded-xl px-3 py-1.5 text-sm ${dragOverFolder === '' ? 'ring-2 ring-indigo-500 ' : ''}${folderFilter === null ? 'bg-stone-700 text-white dark:bg-amber-100 dark:text-stone-900' : 'bg-white/80 text-stone-700 dark:bg-stone-800 dark:text-amber-100'}`}
              >
                Semua folder
              </button>
              {folderCounts.map(([name, count]) => (
                <button
                  key={name}
                  onClick={() => setFolderFilter(name === folderFilter ? null : name)}
                  onDragOver={(e) => onFolderDragOver(e, name)}
                  onDragLeave={() => setDragOverFolder(null)}
                  onDrop={(e) => onFolderDrop(e, name)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm ${dragOverFolder === name ? 'ring-2 ring-indigo-500 ' : ''}${folderFilter === name ? 'bg-stone-700 text-white dark:bg-amber-100 dark:text-stone-900' : 'bg-white/80 text-stone-700 dark:bg-stone-800 dark:text-amber-100'}`}
                >
                  {name}
                  <span className='text-xs opacity-60'>{count}</span>
                </button>
              ))}
            </>
          )}
          <button
            onClick={handleAddFolder}
            className='inline-flex items-center gap-1 rounded-xl border border-dashed border-stone-300 px-3 py-1.5 text-sm text-stone-600 hover:bg-white/70 dark:border-stone-600 dark:text-amber-100 dark:hover:bg-stone-800'
          >
            <Plus className='h-3.5 w-3.5' /> Folder baru
          </button>
          <div className='relative min-w-40 flex-1'>
            <Search className='absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400' />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Cari catatan...'
              className='w-full rounded-xl border border-stone-200 bg-white py-2 pl-10 pr-4 text-stone-900 outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50'
            />
          </div>
          {allTags.length > 0 && (
            <div className='flex items-center gap-2'>
              <Tag className='h-4 w-4 shrink-0 text-stone-400' />
              <select
                value={activeTag ?? ''}
                onChange={(e) => setTagFilter(e.target.value || null)}
                aria-label='Saring catatan berdasarkan tag'
                title='Saring berdasarkan tag'
                className='rounded-xl border border-stone-200 bg-white/80 px-3 py-2 text-sm text-stone-700 outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-100'
              >
                <option value=''>Semua tag</option>
                {allTags.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {dueSoonNotes.length > 0 && (
          <div className='mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100' role='status'>
            <Bell className='h-4 w-4 shrink-0' />
            <span className='flex-1'>Jatuh tempo dalam 7 hari / sudah lewat: {dueSoonNotes.map((n) => { const d = financeDueItems(n.finance)[0]; return `${d?.entry.note || d?.entry.merchant || 'Keuangan'} (${d?.entry.dueDate})` }).join(', ')}</span>
            <button onClick={() => { setSort('due'); setShowArchived(false) }} className='rounded-lg bg-white/70 px-2.5 py-1 text-xs font-medium hover:bg-white dark:bg-stone-800'>Urutkan jatuh tempo</button>
          </div>
        )}

        {!showArchived && !query.trim() && !activeTag && !folderFilter && upcomingAgenda.length > 0 && (
          <section className='mb-4 rounded-2xl border border-slate-200 bg-white/85 p-3 shadow-sm dark:border-slate-700 dark:bg-stone-800/85' aria-label='Agenda hari ini dan mendatang'>
            <div className='mb-2 flex items-center gap-2'>
              <CalendarDays className='h-4 w-4 text-indigo-500' />
              <h2 className='text-sm font-semibold text-stone-800 dark:text-amber-50'>Agenda hari ini &amp; mendatang</h2>
            </div>
            <ul className='space-y-1.5'>
              {upcomingAgenda.map((a) => {
                const done = isDoneOn(a, a.nextDate)
                const label = a.nextDate === todayDate ? 'Hari ini' : a.nextDate === addDaysStr(todayDate, 1) ? 'Besok' : new Date(`${a.nextDate}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
                return (
                  <li key={`${a.noteId}-${a.id}-${a.nextDate}`} className='flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800' style={{ borderLeft: `3px solid ${agendaColorHex(a.color)}` }}>
                    {a.kind === 'task' && (
                      <input
                        type='checkbox'
                        checked={done}
                        onChange={() => toggleAgendaDone(a.noteId, a.id, a.nextDate)}
                        aria-label={`Tandai selesai: ${a.text}`}
                        className='h-4 w-4 shrink-0'
                      />
                    )}
                    <button onClick={() => onOpen(a.noteId)} className='min-w-0 flex-1 text-left'>
                      <span className={`block truncate text-sm ${done ? 'line-through text-stone-400' : 'text-stone-800 dark:text-amber-50'}`}>{a.text}</span>
                      <span className='text-xs text-stone-500 dark:text-stone-400'>
                        {label}{a.time ? ` · ${a.time}` : ''}{a.location ? ` · ${a.location}` : ''}{a.alarmMinutes != null ? ' · alarm' : ''} · {a.noteTitle}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {dragOverFolder !== null && (
          <p className='mb-3 text-xs text-stone-500 dark:text-stone-400'>Lepas untuk memindah ke {dragOverFolder || 'tanpa folder'}.</p>
        )}

        {filtered.length === 0 ? (
          <div className='rounded-2xl border border-dashed border-stone-300 bg-white/50 p-10 text-center text-stone-500 dark:border-stone-700 dark:bg-stone-900/40 dark:text-stone-400'>
            <p className='text-lg'>
              {notes.length === 0 ? 'Belum ada catatan.' : 'Tidak ada catatan yang cocok.'}
            </p>
            <p className='mt-1 text-sm'>
              {notes.length === 0 ? 'Tulis di kotak Buat catatan di atas.' : 'Coba kata kunci atau label lain.'}
            </p>
            {(tagFilter || folderFilter || showArchived) && (
              <button
                onClick={() => { setTagFilter(null); setFolderFilter(null); setShowArchived(false) }}
                className='mt-3 text-sm font-medium text-indigo-600 hover:underline'
              >
                Hapus filter
              </button>
            )}
          </div>
        ) : (
          <>
            {pinned.length > 0 && (
              <section className='mb-6'>
                <h2 className='mb-3 text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400'>
                  Disematkan
                </h2>
                <div className={layout === 'tiles' ? 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6' : 'flex flex-col gap-2'}>
                  {pinned.map((n) => (
                    <div key={n.id} className='relative'>
                      {selectMode && (
                        <input
                          type='checkbox'
                          checked={selected.has(n.id)}
                          onChange={() => toggleSelect(n.id)}
                          className='absolute left-2 top-2 z-10 h-4 w-4'
                          aria-label='Pilih catatan'
                        />
                      )}
                      <NoteCard
                        note={n}
                        layout={layout}
                        folders={folders}
                        searchQuery={query}
                        onOpen={selectMode ? () => toggleSelect(n.id) : onOpen}
                        onPin={onPin}
                        onArchive={onArchive}
                        onDelete={onDelete}
                        onMove={onMoveNote}
                        onAddFolder={onAddFolder}
                        onRenameFolder={onRenameFolder}
                        onDeleteFolder={onDeleteFolder}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {others.length > 0 && (
              <section>
                {pinned.length > 0 && (
                  <h2 className='mb-3 text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400'>
                    Lainnya
                  </h2>
                )}
                <div className={layout === 'tiles' ? 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6' : 'flex flex-col gap-2'}>
                  {others.map((n) => (
                    <div key={n.id} className='relative'>
                      {selectMode && (
                        <input
                          type='checkbox'
                          checked={selected.has(n.id)}
                          onChange={() => toggleSelect(n.id)}
                          className='absolute left-2 top-2 z-10 h-4 w-4'
                          aria-label='Pilih catatan'
                        />
                      )}
                      <NoteCard
                        note={n}
                        layout={layout}
                        folders={folders}
                        searchQuery={query}
                        onOpen={selectMode ? () => toggleSelect(n.id) : onOpen}
                        onPin={onPin}
                        onArchive={onArchive}
                        onDelete={onDelete}
                        onMove={onMoveNote}
                        onAddFolder={onAddFolder}
                        onRenameFolder={onRenameFolder}
                        onDeleteFolder={onDeleteFolder}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <button
        onClick={onCreate}
        aria-label='Catatan Baru'
        title='Catatan Baru'
        className='fab-safe fixed right-5 z-20 inline-flex h-14 w-14 items-center justify-center rounded-full bg-indigo-500 text-white shadow-lg shadow-indigo-500/30 transition hover:bg-indigo-600 sm:right-7'
      >
        <Plus className='h-6 w-6' />
      </button>

      {calendarOpen && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Kalender agenda'>
          <div className='max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900'>
            <div className='mb-3 flex items-center gap-2'>
              <h2 className='flex-1 text-lg font-semibold text-stone-900 dark:text-amber-50'>Kalender agenda</h2>
              {alarmPermission !== 'granted' && (
                <button
                  onClick={() => {
                    void requestAlarmPermission()
                      .then(async (state) => {
                        setAlarmPermission(state)
                        if (state === 'granted') {
                          setNotice('Alarm aktif. Notifikasi akan muncul sesuai jadwal.')
                          await scheduleAgendaReminders(notes)
                        } else {
                          setNotice('Izin notifikasi belum diberikan. Aktifkan dari pengaturan aplikasi.')
                        }
                      })
                      .catch(() => setNotice('Gagal mengatur izin alarm.'))
                  }}
                  className='rounded-lg bg-indigo-500 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-600'
                >
                  Aktifkan alarm
                </button>
              )}
              <button
                onClick={() => {
                  void sendTestAlarm().then((result) => {
                    if (result === 'sent') setNotice('Tes alarm dijadwalkan 5 detik lagi.')
                    else if (result === 'denied') setNotice('Izin notifikasi belum diberikan. Aktifkan dari pengaturan aplikasi.')
                    else setNotice('Tes alarm gagal dijalankan.')
                  })
                }}
                className='rounded-lg border border-indigo-200 px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-950/40'
              >
                Tes alarm
              </button>
              <button onClick={() => setCalendarOpen(false)} aria-label='Tutup' className='rounded-lg p-1 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'><X className='h-5 w-5' /></button>
            </div>
            <div className='mb-3 flex flex-wrap items-center gap-1.5'>
              <div className='flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800'>
                <button
                  onClick={() => setCalendarView('month')}
                  aria-pressed={calendarView === 'month'}
                  className={`rounded-md px-2 py-1 text-xs font-medium ${calendarView === 'month' ? 'bg-white shadow dark:bg-slate-700' : 'text-stone-500 dark:text-stone-300'}`}
                >Bulan</button>
                <button
                  onClick={() => setCalendarView('week')}
                  aria-pressed={calendarView === 'week'}
                  className={`rounded-md px-2 py-1 text-xs font-medium ${calendarView === 'week' ? 'bg-white shadow dark:bg-slate-700' : 'text-stone-500 dark:text-stone-300'}`}
                >Minggu</button>
              </div>
              <button
                onClick={() => {
                  if (calendarView === 'week') setSelectedDate(addDaysStr(selectedDate, -7))
                  else setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))
                }}
                aria-label='Sebelumnya'
                title='Sebelumnya'
                className='rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800'
              ><ChevronLeft className='h-5 w-5' /></button>
              {calendarView === 'month' ? (
                <>
                  <select
                    value={calendarMonth.getMonth()}
                    onChange={(e) => setCalendarMonth(new Date(calendarMonth.getFullYear(), Number(e.target.value), 1))}
                    aria-label='Pilih bulan'
                    title='Pilih bulan'
                    className='rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm font-medium text-stone-900 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50'
                  >
                    {Array.from({ length: 12 }, (_, i) => (
                      <option key={i} value={i}>{new Date(2000, i, 1).toLocaleDateString('id-ID', { month: 'long' })}</option>
                    ))}
                  </select>
                  <select
                    value={calendarMonth.getFullYear()}
                    onChange={(e) => setCalendarMonth(new Date(Number(e.target.value), calendarMonth.getMonth(), 1))}
                    aria-label='Pilih tahun'
                    title='Pilih tahun'
                    className='rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm font-medium text-stone-900 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50'
                  >
                    {monthYearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </>
              ) : (
                <span className='px-1 text-sm font-medium text-stone-900 dark:text-amber-50'>
                  {new Date(`${weekDates[0]}T12:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} – {new Date(`${weekDates[6]}T12:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                </span>
              )}
              <button
                onClick={() => {
                  if (calendarView === 'week') setSelectedDate(addDaysStr(selectedDate, 7))
                  else setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))
                }}
                aria-label='Berikutnya'
                title='Berikutnya'
                className='rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800'
              ><ChevronRight className='h-5 w-5' /></button>
              <button
                onClick={() => {
                  const now = new Date()
                  setSelectedDate(todayStr())
                  setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1))
                }}
                className='ml-auto rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-stone-600 hover:bg-slate-50 dark:border-slate-700 dark:text-amber-100 dark:hover:bg-slate-800'
              >Hari ini</button>
            </div>
            {calendarView === 'month' ? (
              <>
                <div className='mb-1 grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-stone-400'>
                  {WEEKDAY_LABELS.map((d) => <div key={d}>{d}</div>)}
                </div>
                <div className='grid grid-cols-7 gap-1'>
                  {calendarCells.map((day, i) => {
                    if (day == null) return <div key={`e-${i}`} />
                    const y = calendarMonth.getFullYear()
                    const m = String(calendarMonth.getMonth() + 1).padStart(2, '0')
                    const dd = String(day).padStart(2, '0')
                    const ds = `${y}-${m}-${dd}`
                    const has = allAgenda.some((a) => occursOnDate(a, ds))
                    const isSel = selectedDate === ds
                    const isToday = todayDate === ds
                    return (
                      <button
                        key={ds}
                        onClick={() => setSelectedDate(ds)}
                        className={`relative aspect-square rounded-lg text-sm ${isSel ? 'bg-indigo-500 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'} ${has ? 'font-semibold' : ''} ${isToday && !isSel ? 'ring-2 ring-indigo-400' : ''}`}
                      >
                        {day}
                        {has && <span className={`absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full ${isSel ? 'bg-white' : 'bg-indigo-500'}`} />}
                      </button>
                    )
                  })}
                </div>
              </>
            ) : (
              <div className='grid grid-cols-7 gap-1'>
                {weekDates.map((ds) => {
                  const dayNum = Number(ds.slice(8, 10))
                  const isSel = selectedDate === ds
                  const isToday = todayDate === ds
                  const items = allAgenda
                    .filter((a) => occursOnDate(a, ds))
                    .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'))
                  return (
                    <button
                      key={ds}
                      onClick={() => setSelectedDate(ds)}
                      className={`flex min-h-28 flex-col items-stretch gap-1 rounded-lg border p-1 text-left ${isSel ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/30' : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'} ${isToday ? 'ring-2 ring-indigo-400' : ''}`}
                    >
                      <span className={`text-center text-[11px] font-semibold ${isSel ? 'text-indigo-600 dark:text-indigo-300' : 'text-stone-400'}`}>{WEEKDAY_LABELS[weekdayOf(ds)]}</span>
                      <span className={`text-center text-sm font-semibold ${isSel ? 'text-indigo-700 dark:text-indigo-200' : 'text-stone-700 dark:text-amber-50'}`}>{dayNum}</span>
                      {items.slice(0, 3).map((a) => {
                        const done = isDoneOn(a, ds)
                        return (
                          <span
                            key={a.id}
                            className={`truncate rounded px-1 py-0.5 text-[10px] ${done ? 'line-through text-stone-400' : 'text-stone-700 dark:text-amber-50'}`}
                            style={{ backgroundColor: `${agendaColorHex(a.color)}22`, borderLeft: `2px solid ${agendaColorHex(a.color)}` }}
                          >
                            {a.text}
                          </span>
                        )
                      })}
                      {items.length > 3 && <span className='px-1 text-[10px] text-stone-400'>+{items.length - 3}</span>}
                    </button>
                  )
                })}
              </div>
            )}
            <div className='mt-4 max-h-72 space-y-2 overflow-y-auto pr-1'>
              <p className='text-xs font-semibold uppercase tracking-wide text-stone-400'>
                {new Date(`${selectedDate}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
              {selectedAgenda.length === 0 ? (
                <p className='text-sm text-stone-400'>Tidak ada agenda pada tanggal ini.</p>
              ) : (
                <ul className='space-y-2'>
                  {selectedAgenda.map((a) => {
                    const done = isDoneOn(a, selectedDate)
                    return (
                      <li key={a.id} className='space-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900/40' style={{ borderLeft: `4px solid ${agendaColorHex(a.color)}` }}>
                        <div className='flex items-start gap-2'>
                          {a.kind === 'task' && (
                            <input
                              type='checkbox'
                              checked={done}
                              onChange={() => toggleAgendaDone(a.noteId, a.id, selectedDate)}
                              aria-label={`Tandai selesai: ${a.text}`}
                              className='mt-1 h-4 w-4 shrink-0'
                            />
                          )}
                          <div className='min-w-0 flex-1 space-y-1.5'>
                            <div className='flex items-center gap-2'>
                              <input
                                value={a.text}
                                onChange={(e) => updateAgendaItem(a.noteId, a.id, { text: e.target.value })}
                                aria-label='Teks agenda'
                                className={`min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-sm outline-none focus:border-slate-200 focus:bg-white dark:focus:border-slate-700 dark:focus:bg-slate-800 ${done ? 'line-through text-stone-400' : 'font-medium text-stone-800 dark:text-amber-50'}`}
                              />
                              <button
                                onClick={() => deleteAgendaItem(a.noteId, a.id)}
                                aria-label={`Hapus agenda: ${a.text}`}
                                title='Hapus agenda'
                                className='rounded p-1 text-stone-400 hover:text-red-500'
                              ><Trash2 className='h-4 w-4' /></button>
                            </div>
                            <div className='flex flex-wrap items-center gap-1.5'>
                              <input
                                type='date'
                                value={a.date}
                                onChange={(e) => updateAgendaItem(a.noteId, a.id, { date: e.target.value })}
                                aria-label='Tanggal agenda'
                                className='rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50'
                              />
                              <input
                                type='time'
                                value={a.time || ''}
                                onChange={(e) => updateAgendaItem(a.noteId, a.id, { time: e.target.value || undefined })}
                                aria-label='Jam acara'
                                className='rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50'
                              />
                              <input
                                value={a.location || ''}
                                onChange={(e) => updateAgendaItem(a.noteId, a.id, { location: e.target.value || undefined })}
                                placeholder='Tempat'
                                aria-label='Tempat agenda'
                                className='min-w-24 flex-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50'
                              />
                              <span className='rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'>
                                {a.kind === 'task' ? 'Tugas' : 'Acara'}
                              </span>
                              <span className='text-xs text-stone-500 dark:text-stone-400'>
                                {a.noteTitle}{a.alarmMinutes != null ? ` · alarm ${a.alarmMinutes} mnt` : ''}{a.repeat ? ` · ${repeatSummary(a)}` : ''}
                              </span>
                              <button
                                onClick={() => { setCalendarOpen(false); onOpen(a.noteId) }}
                                className='ml-auto rounded-md px-1.5 py-0.5 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40'
                              >Buka catatan</button>
                            </div>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            {upcomingAlarms.length > 0 && (
              <div className='mt-4 border-t border-slate-200 pt-3 dark:border-slate-700'>
                <p className='mb-1.5 text-xs font-semibold uppercase tracking-wide text-stone-400'>Alarm berikutnya</p>
                <ul className='space-y-1'>
                  {upcomingAlarms.map((al, idx) => (
                    <li key={`${al.at.getTime()}-${idx}`} className='flex items-start gap-2 text-xs text-stone-600 dark:text-stone-300'>
                      <Bell className='mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500' />
                      <span className='min-w-0 flex-1'>
                        <span className='font-medium text-stone-800 dark:text-amber-50'>{al.title}</span>
                        <span className='text-stone-500 dark:text-stone-400'> · {al.at.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} {al.at.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className='mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 text-xs dark:border-slate-700'>
              <label className='flex items-center gap-2 text-stone-600 dark:text-stone-300'>
                <input
                  type='checkbox'
                  checked={summaryEnabled}
                  onChange={(e) => setSummaryEnabled(e.target.checked)}
                />
                Ringkasan harian
              </label>
              {summaryEnabled && (
                <input
                  type='time'
                  value={summaryTime}
                  onChange={(e) => setSummaryTime(e.target.value)}
                  aria-label='Jam ringkasan harian'
                  className='rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-amber-50'
                />
              )}
              <span className='text-stone-400'>Notifikasi berisi agenda hari itu.</span>
            </div>
          </div>
        </div>
      )}

      {templateOpen && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Catatan dari template'>
          <div className='max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900'>
            <div className='mb-1 flex items-start gap-3'>
              <h2 className='flex-1 text-lg font-semibold text-stone-900 dark:text-amber-50'>Catatan dari template</h2>
              <button onClick={() => setTemplateOpen(false)} aria-label='Tutup' className='rounded-lg p-1 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'><X className='h-5 w-5' /></button>
            </div>
            <p className='mb-4 text-sm leading-snug text-stone-500 dark:text-stone-400'>Pilih template untuk membuat catatan baru.</p>
                            {tplList.length === 0 ? (
              <p className='text-sm text-stone-400'>Belum ada template. Simpan catatan sebagai template dari editor.</p>
            ) : (
              <ul className='space-y-2'>
                {tplList.map((t) => (
                  <li key={t.id} className='flex items-center gap-2 rounded-xl border border-stone-200 p-3 dark:border-stone-700'>
                    <div className='min-w-0 flex-1'>
                      <p className='truncate text-sm font-medium text-stone-900 dark:text-amber-50'>{t.name}</p>
                      <p className='truncate text-xs text-stone-400'>{t.title || 'Tanpa judul'}</p>
                    </div>
                    <button
                      onClick={() => { void onQuickCreate(t.title || 'Catatan baru', t.contentHtml, 'default' as any, t.folder, false); setTemplateOpen(false) }}
                      className='rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-600'
                    >Pakai</button>
                    <button
                      onClick={() => { removeTemplate(t.id); setTplList(loadTemplates()) }}
                      className='rounded-lg border border-stone-200 px-2 py-1.5 text-xs text-stone-500 hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800'
                      aria-label='Hapus template'
                    ><Trash2 className='h-3.5 w-3.5' /></button>
                  </li>
                ))}
              </ul>
            )}
            <div className='mt-4 flex justify-end'>
              <button onClick={() => setTemplateOpen(false)} className='rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'>Tutup</button>
            </div>
          </div>
        </div>
      )}

      {importOpen && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Impor dari luar'>
          <div className='max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900'>
            <div className='mb-1 flex items-start gap-3'>
              <h2 className='flex-1 text-lg font-semibold text-stone-900 dark:text-amber-50'>Tambah tulisan atau file</h2>
              <button onClick={() => setImportOpen(false)} aria-label='Tutup' className='rounded-lg p-1 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'><X className='h-5 w-5' /></button>
            </div>
            <p className='mb-4 text-sm leading-snug text-stone-500 dark:text-stone-400'>Tempel tulisan, atau pilih file teks, Markdown, atau HTML. Isi akan dirapikan agar nyaman dibaca.</p>
            <label className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400' htmlFor='import-title'>Judul catatan</label>
            <input id='import-title' value={importTitle} onChange={(e) => setImportTitle(e.target.value)} placeholder='Judul (boleh kosong)' list='import-folder-options' className='mb-3 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50' />
            <textarea id='import-body' value={importText} onChange={(e) => setImportText(e.target.value)} placeholder='Tempel tulisan di sini…' rows={8} className='mb-3 w-full resize-y rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50' />
            <label className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400' htmlFor='import-folder'>Folder (opsional)</label>
            <input id='import-folder' value={importFolder} onChange={(e) => setImportFolder(e.target.value)} placeholder='Nama folder' list='import-folder-options' className='mb-4 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50' />
            <datalist id='import-folder-options'>{folders.map((f) => <option key={f} value={f} />)}</datalist>
            <input ref={importTextRef} type='file' accept='.txt,.md,.markdown,.html,.htm,text/plain,text/markdown,text/html' className='hidden' onChange={handleTextFile} />
            <div className='flex flex-wrap gap-2'>
              <button onClick={() => importTextRef.current?.click()} className='inline-flex items-center gap-2 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'><FileUp className='h-4 w-4' /> Pilih file</button>
              <button onClick={() => setImportOpen(false)} className='flex-1 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'>Batal</button>
              <button onClick={() => void submitImportText()} disabled={!importText.trim() || importBusy} className='flex-1 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50'>{importBusy ? 'Menyimpan…' : 'Simpan catatan'}</button>
            </div>
          </div>
        </div>
      )}

      {selectMode && selected.size > 0 && (
        <div className='fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-2xl bg-white px-4 py-2 shadow-2xl dark:bg-stone-900'>
          <span className='text-sm font-medium text-stone-700 dark:text-amber-50'>{selected.size} dipilih</span>
          <button
            onClick={() => { selected.forEach((id) => void onArchive(id, true)); clearSelection() }}
            className='rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-amber-50 dark:hover:bg-slate-700'
          >Arsipkan</button>
          <button
            onClick={() => { selected.forEach((id) => void onDelete(id)); clearSelection() }}
            className='rounded-xl bg-red-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-600'
          >Hapus</button>
          <button onClick={clearSelection} className='rounded-xl border border-stone-200 px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'>Batal</button>
        </div>
      )}

      {ownerOpen && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Profil perangkat'>
          <div className='w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900'>
            <div className='mb-1 flex items-start gap-3'>
              <h2 className='flex-1 text-lg font-semibold text-stone-900 dark:text-amber-50'>Profil perangkat ini</h2>
              <button onClick={() => setOwnerOpen(false)} aria-label='Tutup' className='rounded-lg p-1 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'>
                <X className='h-5 w-5' />
              </button>
            </div>
            <p className='mb-4 text-sm leading-snug text-stone-500 dark:text-stone-400'>
              Nama ini ditulis ke file ekspor. Impor akan memperingatkan Anda bila label file berbeda. Nama tidak dikirim ke server.
            </p>
            <label className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400' htmlFor='owner-name'>Nama atau email pemilik</label>
            <input
              id='owner-name'
              value={ownerDraft}
              onChange={(e) => setOwnerDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSaveOwner() }}
              placeholder='mis. Ani'
              autoFocus
              className='mb-4 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50'
            />
            <div className='flex gap-2'>
              <button onClick={() => setOwnerOpen(false)} className='flex-1 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'>
                Batal
              </button>
              <button onClick={handleSaveOwner} className='flex-1 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-600'>
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {newFolderOpen && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Folder baru'>
          <div className='w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900'>
            <div className='mb-1 flex items-start gap-3'>
              <h2 className='flex-1 text-lg font-semibold text-stone-900 dark:text-amber-50'>Folder baru</h2>
              <button onClick={() => setNewFolderOpen(false)} aria-label='Tutup' className='rounded-lg p-1 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'>
                <X className='h-5 w-5' />
              </button>
            </div>
            <p className='mb-4 text-sm leading-snug text-stone-500 dark:text-stone-400'>Tulis nama folder, lalu klik Tambah.</p>
            <label className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400' htmlFor='new-folder-name'>Nama folder</label>
            <input
              id='new-folder-name'
              ref={newFolderInputRef}
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') confirmAddFolder() }}
              placeholder='mis. Keuangan'
              className='mb-4 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50'
            />
            <div className='flex gap-2'>
              <button onClick={() => setNewFolderOpen(false)} className='flex-1 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'>
                Batal
              </button>
              <button onClick={confirmAddFolder} disabled={!newFolderName.trim()} className='flex-1 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50'>
                Tambah
              </button>
            </div>
          </div>
        </div>
      )}

      {reportOpen && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Laporan keuangan'>
          <div className='max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900'>
            <div className='mb-1 flex items-start gap-3'>
              <h2 className='flex-1 text-lg font-semibold text-stone-900 dark:text-amber-50'>Laporan keuangan</h2>
              <button onClick={() => setReportOpen(false)} aria-label='Tutup' className='rounded-lg p-1 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'><X className='h-5 w-5' /></button>
            </div>
            <div className='mb-3 flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800'>
              {([['mingguan', 'Mingguan'], ['bulanan', 'Bulanan'], ['tahunan', 'Tahunan']] as const).map(([v, l]) => (
                <button key={v} onClick={() => setReportPeriod(v)} className={`flex-1 rounded-lg px-2 py-1.5 text-sm ${reportPeriod === v ? 'bg-white shadow dark:bg-slate-700' : 'text-stone-600 dark:text-amber-100'}`}>{l}</button>
              ))}
            </div>
            <p className='mb-3 text-sm text-stone-500 dark:text-stone-400'>{report.periodLabel} · {report.count} catatan</p>
            <div className='mb-4 space-y-1 text-sm'>
              <div className='flex justify-between'><span>Pemasukan</span><span className='font-medium text-emerald-600'>{money(report.income)}</span></div>
              <div className='flex justify-between'><span>Pengeluaran</span><span className='font-medium text-red-600'>{money(report.expense)}</span></div>
            </div>
            {report.items.length === 0 ? (
              <p className='text-sm text-stone-400'>Tidak ada catatan keuangan pada periode ini.</p>
            ) : (
              <ul className='space-y-2'>
                {report.items.map(({ note, entry }, i) => (
                  <li key={`${note.id}-${entry.id}-${i}`} className='flex items-center justify-between gap-2 text-sm'>
                    <button onClick={() => { setReportOpen(false); onOpen(note.id) }} className='min-w-0 flex-1 truncate text-left text-stone-700 hover:underline dark:text-amber-100'>
                      {entry.date} · {entry.note || entry.category || (entry.type === 'income' ? 'Pemasukan' : 'Pengeluaran')}{entry.merchant ? ` · ${entry.merchant}` : ''}{entry.dueDate ? ` · tempo ${entry.dueDate}` : ''}
                    </button>
                    <span className={entry.type === 'income' ? 'text-emerald-600' : 'text-red-600'}>{entry.type === 'income' ? '+' : '−'}{money(entry.amount || 0)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {pending && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Konfirmasi impor'>
          <div className='w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900'>
            <h2 className='mb-1 text-lg font-semibold text-stone-900 dark:text-amber-50'>Gabung file ini?</h2>
            <p className='mb-3 break-all text-sm text-stone-500 dark:text-stone-400'>{pending.fileName}</p>

            {differentOwner ? (
              <div className='mb-4 flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100' role='alert'>
                <AlertTriangle className='mt-0.5 h-5 w-5 shrink-0' />
                <div>
                  <p className='font-medium'>File berasal dari profil lain.</p>
                  <p className='mt-1 leading-snug'>
                    File: <strong>{pending.payload.owner || 'tanpa label'}</strong>. Perangkat ini: <strong>{owner || 'tanpa label'}</strong>.
                    Lanjutkan hanya bila file ini memang milik Anda di perangkat lain.
                  </p>
                </div>
              </div>
            ) : pending.payload.legacy ? (
              <div className='mb-4 flex gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300' role='status'>
                <AlertTriangle className='mt-0.5 h-5 w-5 shrink-0 text-stone-400' />
                <p>Ini file cadangan lama tanpa label pemilik. Catatannya tetap digabung seperti biasa.</p>
              </div>
            ) : (
              <div className='mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'>
                Label cocok: <strong>{pending.payload.owner || owner || 'tanpa label'}</strong>
              </div>
            )}

            <dl className='mb-4 space-y-1 text-sm text-stone-600 dark:text-stone-300'>
              <div className='flex justify-between gap-4'><dt>Catatan di file</dt><dd className='font-medium'>{pending.payload.notes.length}</dd></div>
              <div className='flex justify-between gap-4'><dt>Folder di file</dt><dd className='font-medium'>{pending.payload.folders.length}</dd></div>
              <div className='flex justify-between gap-4'><dt>Catatan terhapus di file</dt><dd className='font-medium'>{pending.payload.tombstones.length}</dd></div>
              {pending.payload.exportedAt && (
                <div className='flex justify-between gap-4'><dt>Diekspor</dt><dd className='font-medium'>{new Date(pending.payload.exportedAt).toLocaleString('id-ID')}</dd></div>
              )}
            </dl>
            <p className='mb-4 text-xs leading-snug text-stone-400'>
              Gabung, bukan timpa semua. Versi catatan dengan waktu ubah terbaru menang. Catatan yang hanya ada di perangkat ini tetap aman.
            </p>
            <div className='flex gap-2'>
              <button onClick={() => setPending(null)} disabled={busy} className='flex-1 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'>
                Batal
              </button>
              <button onClick={() => void confirmImport()} disabled={busy} className='flex-1 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-60'>
                {busy ? 'Menggabung…' : 'Ya, gabung'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
