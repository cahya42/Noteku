import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react'
import { ArrowLeft, Pin, Tag, Palette, BookOpen, Share2, Printer, Bookmark, Mic, MicOff, Folder, Plus, Wallet, X, Pencil } from 'lucide-react'
import { nativeStartRecording, nativeStopRecording } from '../lib/nativeAudio'
import { nativePrintHtml } from '../lib/nativePrint'
import type { Attachment, Finance, Note, NoteColor } from '../types'
import { FinanceView } from './FinanceView'
import { AgendaEditor } from './AgendaEditor'
import { repeatSummary, isDoneOn, agendaColorHex } from '../lib/agenda'
import { addTemplate } from '../lib/templates'
import { newId } from '../lib/db'

const RichTextEditor = lazy(() =>
  import('./RichTextEditor').then((m) => ({ default: m.RichTextEditor }))
)
const NoteMediaPanel = lazy(() =>
  import('./NoteMediaPanel').then((m) => ({ default: m.NoteMediaPanel }))
)

interface Props {
  note: Note
  folders: string[]
  onAddFolder: (name: string) => void
  onBack: () => void
  onSave: (note: Note) => void
  /** True = langsung buka mode edit (mis. catatan baru). */
  startEditing?: boolean
}

const colorOptions: NoteColor[] = ['default', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray']
const colorHex: Record<NoteColor, string> = {
  default: '#94a3b8', red: '#f87171', orange: '#fb923c', yellow: '#facc15', green: '#4ade80',
  teal: '#2dd4bf', blue: '#60a5fa', purple: '#a78bfa', pink: '#f472b6', gray: '#9ca3af',
}

const initialTabFor = (n: Note): 'doc' | 'agenda' | 'media' => {
  if (n.finance) return 'media'
  return 'doc'
}

export function NoteEditor({ note, folders, onAddFolder, onBack, onSave, startEditing = false }: Props) {
  const [title, setTitle] = useState(note.title)
  const [content, setContent] = useState(note.content)
  const [contentHtml, setContentHtml] = useState(note.contentHtml)
  const [agenda, setAgenda] = useState(note.agenda)
  const [folder, setFolder] = useState(note.folder ?? '')
  const [tags, setTags] = useState<string[]>(note.tags)
  const [color, setColor] = useState<NoteColor>(note.color)
  const [pinned, setPinned] = useState(note.pinned)
  const [recording, setRecording] = useState(false)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const [attachments, setAttachments] = useState<Attachment[]>(() => {
    const all = note.attachments ?? []
    const docText = `${note.contentHtml ?? ''} ${JSON.stringify(note.content ?? '')}`
    // Gambar sisipan dokumen lama tersimpan juga sebagai lampiran. Buang salinan
    // yang datanya sudah ada di dokumen; lampiran lain (termasuk bukti bayar) tetap.
    return all.filter((a) => !(a.kind !== 'payment' && a.dataUrl && docText.includes(a.dataUrl)))
  })
  const [finance, setFinance] = useState<Finance | null>(() => {
    const f = note.finance ?? null
    return f ? { ...f, title: 'Keuangan' } : null
  })
  const [tab, setTab] = useState<'doc' | 'agenda' | 'media'>(() => initialTabFor(note))
  const [editing, setEditing] = useState(startEditing)
  const [copied, setCopied] = useState(false)
  const [tagInput, setTagInput] = useState('')
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const newFolderInputRef = useRef<HTMLInputElement>(null)
  const saveTimer = useRef<any>(null)

  const buildNote = useCallback((): Note => ({
    ...note,
    title,
    content,
    contentHtml,
    agenda,
    folder: folder.trim(),
    tags,
    color,
    pinned,
    attachments,
    finance,
    updatedAt: Date.now(),
  }), [note, title, content, contentHtml, agenda, folder, tags, color, pinned, attachments, finance])

  useEffect(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      onSave(buildNote())
    }, 600)
    return () => clearTimeout(saveTimer.current)
  }, [buildNote, onSave])

  const addTag = () => {
    const t = tagInput.trim()
    if (t && !tags.includes(t)) setTags([...tags, t])
    setTagInput('')
  }

  const folderOptions = folder.trim() && !folders.includes(folder.trim())
    ? [...folders, folder.trim()]
    : folders

  const addFolder = () => {
    setNewFolderName('')
    setNewFolderOpen(true)
    requestAnimationFrame(() => newFolderInputRef.current?.focus())
  }

  const confirmAddFolder = () => {
    const name = newFolderName.trim()
    if (!name) return
    onAddFolder(name)
    setFolder(name)
    setNewFolderOpen(false)
    setNewFolderName('')
  }

  const isFinanceNote = Boolean(finance)
  const proofCount = attachments.filter((a) => a.kind === 'payment').length

  const handleSaveTemplate = () => {
    const name = window.prompt('Nama template:', title.trim() || 'Template baru')
    if (!name) return
    addTemplate({ name: name.trim(), title: title.trim(), contentHtml: contentHtml || '', folder: folder.trim(), tags: [...tags] })
    // eslint-disable-next-line no-alert
    alert('Template tersimpan.')
  }

  const handleRecordToggle = async () => {
    // Di aplikasi native, pakai perekam native agar tidak bergantung pada WebView.
    const isNative = (window as any).Capacitor?.isNativePlatform?.() === true
    if (isNative) {
      if (recording) {
        setRecording(false)
        try {
          const res = await nativeStopRecording()
          setAttachments((prev) => [...prev, {
            id: newId(),
            name: `rekaman-${new Date().toLocaleTimeString('id-ID')}.m4a`,
            kind: 'audio',
            dataUrl: res.dataUrl,
            mime: res.mime,
            size: res.size,
            createdAt: Date.now(),
          }])
        } catch (e) {
          const msg = (e as { message?: string } | null)?.message || ''
          if (msg.includes('permission_denied')) {
            alert('Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan aplikasi.')
          } else {
            alert('Gagal mengakses mikrofon: ' + msg)
          }
        }
        return
      }
      try {
        await nativeStartRecording()
        setRecording(true)
      } catch (e) {
        const msg = (e as { message?: string } | null)?.message || ''
        if (msg.includes('permission_denied')) {
          alert('Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan aplikasi.')
        } else {
          alert('Gagal mengakses mikrofon: ' + msg)
        }
      }
      return
    }
    if (recording) {
      recorderRef.current?.stop()
      setRecording(false)
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      alert('Perangkat/WebView tidak mendukung rekam suara. Perbarui Android System WebView.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      chunksRef.current = []
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data) }
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' })
        const reader = new FileReader()
        reader.onload = () => {
          const dataUrl = String(reader.result || '')
          if (!dataUrl) return
          setAttachments((prev) => [...prev, {
            id: newId(),
            name: `rekaman-${new Date().toLocaleTimeString('id-ID')}.webm`,
            kind: 'audio',
            dataUrl,
            mime: blob.type || 'audio/webm',
            size: blob.size,
            createdAt: Date.now(),
          }])
        }
        reader.readAsDataURL(blob)
      }
      mr.start()
      recorderRef.current = mr
      setRecording(true)
    } catch (e) {
      const name = (e as { name?: string } | null)?.name
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        alert('Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan aplikasi.')
      } else {
        alert('Gagal mengakses mikrofon.')
      }
    }
  }

  const handlePrint = async () => {
    const titleText = (title.trim() || 'Tanpa judul').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] as string))
    // Di aplikasi native, window.open bisa membuka jendela yang sulit ditutup.
    const isNative = (window as any).Capacitor?.isNativePlatform?.() === true
    if (isNative) {
      const titleText = title.trim() || 'Tanpa judul'
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${titleText}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:760px;margin:24px auto;padding:0 20px;color:#111;line-height:1.6}h1{font-size:1.6em;margin-bottom:12px}img{max-width:100%;height:auto}</style></head><body><h1>${titleText}</h1>${contentHtml || ''}</body></html>`
      try { await nativePrintHtml(html, titleText) } catch { window.print() }
      return
    }
    const w = window.open('', '_blank')
    if (!w) { window.print(); return }
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${titleText}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:760px;margin:24px auto;padding:0 20px;color:#111;line-height:1.6}h1{font-size:1.6em;margin-bottom:12px}img{max-width:100%;height:auto}@media print{body{margin:0;max-width:none}}</style></head><body><h1>${titleText}</h1>${contentHtml || ''}</body></html>`)
    w.document.close()
    w.focus()
    setTimeout(() => { w.print() }, 400)
  }

  const handleShare = async () => {
    const text = `${title.trim() || 'Tanpa judul'}\n\n${(contentHtml || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()}`
    try {
      if (navigator.share) {
        await navigator.share({ title: title.trim() || 'Tanpa judul', text })
        return
      }
    } catch (e) {
      // pengguna membatalkan atau tidak didukung, lanjut ke clipboard
    }
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // ignore
    }
  }

  // Mode lihat: tampilan baca penuh yang rapi. Panah kiri kembali ke beranda,
  // ikon pensil di kanan atas membuka mode edit.
  if (!editing) {
    const hasDoc = (contentHtml || '').replace(/<[^>]*>/g, ' ').trim().length > 0 || /<img/i.test(contentHtml || '')
    const hasAgenda = (agenda?.length ?? 0) > 0
    const hasFinance = Boolean(finance)
    const sections: { key: 'doc' | 'agenda' | 'media'; label: string }[] = []
    if (hasDoc) sections.push({ key: 'doc', label: 'Dokumen' })
    if (hasAgenda) sections.push({ key: 'agenda', label: 'Agenda' })
    if (hasFinance) sections.push({ key: 'media', label: 'Keuangan' })
    const base = tab === 'media' ? 'media' : tab === 'agenda' ? 'agenda' : 'doc'
    const viewTab: 'doc' | 'agenda' | 'media' = sections.some((s) => s.key === base) ? base : (sections[0]?.key ?? 'doc')
    const viewTitle = isFinanceNote ? 'Keuangan' : title.trim() || 'Tanpa judul'

    return (
      <div className="min-h-screen flex flex-col bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-stone-900 dark:via-amber-950 dark:to-stone-900">
        <header className="sticky top-0 z-10 border-b border-slate-200/70 bg-white/85 shadow-sm backdrop-blur-md dark:border-slate-700/70 dark:bg-slate-900/85">
          <div className="mx-auto flex max-w-3xl items-center gap-2 px-2 py-2 sm:px-4 sm:py-3">
            <button onClick={onBack} aria-label="Kembali ke beranda" title="Kembali ke beranda" className="shrink-0 rounded-lg p-2 text-stone-700 hover:bg-slate-100 dark:text-amber-50 dark:hover:bg-slate-800">
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-stone-900 dark:text-amber-50 sm:text-lg">{viewTitle}</h1>
            <button
              onClick={handlePrint}
              aria-label="Cetak PDF"
              title="Cetak / simpan PDF"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-100 px-2.5 sm:px-3 py-2 text-sm font-medium text-stone-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-amber-50 dark:hover:bg-slate-700"
            >
              <Printer className="h-4 w-4" />
              <span className="hidden sm:inline">Cetak</span>
            </button>
            <button
              onClick={() => { setTab(viewTab); setEditing(true) }}
              aria-label="Edit catatan"
              title="Edit catatan"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-600"
            >
              <Pencil className="h-4 w-4" />
              <span className="hidden sm:inline">Edit</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-3xl flex-1 px-3 py-4 sm:px-4">
          {sections.length > 1 && (
            <div className="mb-3 flex w-fit max-w-full flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist" aria-label="Bagian catatan">
              {sections.map((s) => (
                <button
                  key={s.key}
                  role="tab"
                  aria-selected={viewTab === s.key}
                  onClick={() => setTab(s.key)}
                  className={`rounded-lg px-3 py-1.5 text-sm ${viewTab === s.key ? 'bg-white shadow dark:bg-slate-700' : 'text-stone-600 dark:text-stone-300'}`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          {sections.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-stone-500 shadow-sm dark:border-slate-700 dark:bg-stone-800 dark:text-stone-300">
              Catatan ini masih kosong. Klik ikon pensil di kanan atas untuk mulai menulis.
            </div>
          ) : viewTab === 'doc' ? (
            <article className="note-prose rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-stone-800 sm:p-7" dangerouslySetInnerHTML={{ __html: contentHtml || '' }} />
          ) : viewTab === 'agenda' ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-stone-800 sm:p-7">
              <ul className="space-y-2">
                {agenda.map((a) => {
                  const done = isDoneOn(a, a.date)
                  return (
                    <li key={a.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-900/40" style={{ borderLeft: `4px solid ${agendaColorHex(a.color)}` }}>
                      {a.kind === 'task' && (
                        <input type="checkbox" checked={done} readOnly className="h-4 w-4" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm ${done ? 'line-through text-stone-400' : 'text-stone-800 dark:text-amber-50'}`}>{a.text}</p>
                        <p className="text-xs text-stone-500 dark:text-stone-400">{a.kind === 'task' ? 'Tugas' : 'Acara'} · {a.date}{a.time ? ` ${a.time}` : ''}{a.alarmMinutes != null ? ` · alarm ${a.alarmMinutes} mnt${!a.time && a.alarmTime ? ` pukul ${a.alarmTime}` : ''}` : ''}{a.repeat ? ` · ${repeatSummary(a)}` : ''}</p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-stone-800 sm:p-7">
              <FinanceView finance={finance} attachments={attachments} />
            </div>
          )}
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-stone-900 dark:via-amber-950 dark:to-stone-900">
      <header className="sticky top-0 z-10 backdrop-blur-md bg-white/85 dark:bg-slate-900/85 border-b border-slate-200/70 dark:border-slate-700/70 shadow-sm">
        <div className="max-w-6xl mx-auto px-2 sm:px-4 py-2 sm:py-3 flex items-center gap-1.5 sm:gap-3">
          <button onClick={onBack} aria-label="Kembali ke beranda" title="Kembali ke beranda" className="p-1.5 sm:p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0">
            <ArrowLeft className="w-5 h-5" />
          </button>
          {isFinanceNote ? (
            <span className="flex-1 min-w-0 truncate text-base sm:text-lg font-semibold">Keuangan</span>
          ) : (
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Judul catatan"
              className="flex-1 min-w-0 text-base sm:text-lg font-semibold bg-transparent outline-none"
            />
          )}
          <button onClick={() => setPinned(!pinned)} className={`p-1.5 sm:p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 ${pinned ? 'text-indigo-500' : ''}`} title="Pin">
            <Pin className="w-5 h-5" />
          </button>
          <button onClick={() => setEditing(false)} aria-label="Mode baca" title="Mode baca" className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-slate-100 text-stone-700 text-sm font-medium hover:bg-slate-200 dark:bg-slate-800 dark:text-amber-50 dark:hover:bg-slate-700 shrink-0">
            <BookOpen className="w-4 h-4" />
            <span className="hidden sm:inline">Mode baca</span>
          </button>
          <button onClick={handlePrint} aria-label="Cetak PDF" title="Cetak / simpan PDF" className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-slate-100 text-stone-700 text-sm font-medium hover:bg-slate-200 dark:bg-slate-800 dark:text-amber-50 dark:hover:bg-slate-700 shrink-0">
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">Cetak</span>
          </button>
          <button onClick={handleSaveTemplate} aria-label="Simpan template" title="Simpan sebagai template" className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-slate-100 text-stone-700 text-sm font-medium hover:bg-slate-200 dark:bg-slate-800 dark:text-amber-50 dark:hover:bg-slate-700 shrink-0">
            <Bookmark className="w-4 h-4" />
            <span className="hidden sm:inline">Template</span>
          </button>
          <button onClick={() => void handleRecordToggle()} aria-label="Rekam suara" title="Rekam suara" className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-sm font-medium shrink-0 ${recording ? 'bg-red-500 text-white hover:bg-red-600' : 'bg-slate-100 text-stone-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-amber-50 dark:hover:bg-slate-700'}`}>
            {recording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span className="hidden sm:inline">{recording ? 'Stop' : 'Rekam'}</span>
          </button>
          <button onClick={handleShare} aria-label="Bagikan" title="Bagikan" className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-indigo-500 text-white text-sm font-medium hover:bg-indigo-600 shrink-0">
            <Share2 className="w-4 h-4" />
            <span className="hidden sm:inline">{copied ? 'Tersalin' : 'Bagikan'}</span>
          </button>
        </div>
      </header>

      <div className="max-w-6xl mx-auto w-full px-4 pt-3 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 rounded-xl p-1">
          <button onClick={() => setTab('doc')} className={`px-4 py-1.5 rounded-lg text-sm ${tab === 'doc' ? 'bg-white dark:bg-slate-700 shadow' : ''}`}>Dokumen</button>
          <button onClick={() => setTab('agenda')} className={`px-4 py-1.5 rounded-lg text-sm ${tab === 'agenda' ? 'bg-white dark:bg-slate-700 shadow' : ''}`}>Agenda</button>
          <button onClick={() => setTab('media')} className={`inline-flex items-center gap-1 px-4 py-1.5 rounded-lg text-sm ${tab === 'media' ? 'bg-white dark:bg-slate-700 shadow' : ''}`}>
            <Wallet className="w-4 h-4" /> Keuangan
            {(proofCount > 0 || finance) && <span className="rounded-full bg-indigo-500 px-1.5 text-[11px] text-white">{proofCount + (finance ? 1 : 0)}</span>}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <Folder className="w-4 h-4 text-slate-400" />
          <select
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            title="Folder"
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm w-40"
          >
            <option value="">Tanpa folder</option>
            {folderOptions.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <button
            onClick={addFolder}
            title="Folder baru"
            aria-label="Folder baru"
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex items-center gap-2">
          <Tag className="w-4 h-4 text-slate-400" />
          <input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag() } }}
            placeholder="Tambah tag..."
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <button onClick={addTag} className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-sm">+</button>
        </div>
        <div className="flex gap-1 flex-wrap">
          {tags.map((t) => (
            <span key={t} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">
              {t}
              <button onClick={() => setTags(tags.filter((x) => x !== t))} className="hover:text-red-500">×</button>
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <Palette className="w-4 h-4 text-slate-400" />
          <div className="flex flex-wrap gap-1">
            {colorOptions.map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={`w-6 h-6 rounded-full border-2 ${color === c ? 'border-slate-900 dark:border-white' : 'border-transparent'}`}
                style={{ background: colorHex[c] }}
                title={c}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 max-w-6xl mx-auto w-full px-4 py-4">
        <div className="h-[calc(100vh-220px)] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center text-sm text-stone-500 dark:text-stone-300">
                Memuat…
              </div>
            }
          >
            {tab === 'doc' ? (
              <RichTextEditor
                content={content}
                onChange={(json, html) => { setContent(json); setContentHtml(html) }}
              />
            ) : tab === 'agenda' ? (
              <div className="h-full overflow-y-auto p-4">
                <AgendaEditor agenda={agenda} onChange={setAgenda} />
              </div>
            ) : (
              <div className="h-full overflow-y-auto p-4">
                <NoteMediaPanel
                  attachments={attachments}
                  finance={finance}
                  onAttachmentsChange={setAttachments}
                  onFinanceChange={setFinance}
                />
                {attachments.some((a) => a.kind === 'audio') && (
                  <div className='mt-3 space-y-2'>
                    <p className='text-xs font-medium text-stone-500 dark:text-stone-400'>Rekaman suara</p>
                    {attachments.filter((a) => a.kind === 'audio').map((a) => (
                      <div key={a.id} className='flex items-center gap-2 rounded-xl border border-stone-200 p-2 dark:border-stone-700'>
                        <audio controls src={a.dataUrl} className='h-8 flex-1' />
                        <button onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))} className='rounded-lg p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800' aria-label='Hapus rekaman'>
                          <X className='h-4 w-4' />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Suspense>
        </div>
      </div>

      {newFolderOpen && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Folder baru'>
          <div className='w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-800'>
            <div className='mb-1 flex items-start gap-3'>
              <h2 className='flex-1 text-lg font-semibold text-stone-900 dark:text-amber-50'>Folder baru</h2>
              <button onClick={() => setNewFolderOpen(false)} aria-label='Tutup' className='rounded-lg p-1 text-stone-500 hover:bg-slate-100 dark:hover:bg-stone-800'>
                <X className='h-5 w-5' />
              </button>
            </div>
            <p className='mb-4 text-sm leading-snug text-stone-500 dark:text-stone-400'>Tulis nama folder, lalu klik Tambah.</p>
            <label className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400' htmlFor='editor-new-folder-name'>Nama folder</label>
            <input
              id='editor-new-folder-name'
              ref={newFolderInputRef}
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') confirmAddFolder() }}
              placeholder='mis. Keuangan'
              className='mb-4 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-slate-800 dark:text-amber-50'
            />
            <div className='flex gap-2'>
              <button onClick={() => setNewFolderOpen(false)} className='flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'>
                Batal
              </button>
              <button onClick={confirmAddFolder} disabled={!newFolderName.trim()} className='flex-1 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50'>
                Tambah
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}