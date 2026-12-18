import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react'
import { ArrowLeft, Pin, Tag, Palette, BookOpen, Printer, Bookmark, Folder, Plus, Wallet, X, Pencil, MoreVertical, Check, Camera, Image as ImageIcon, CheckSquare, Mic, Share2 } from 'lucide-react'
import type { RichTextEditorApi } from './RichTextEditor'
import { nativePrintHtml } from '../lib/nativePrint'
import type { Attachment, Finance, Note, NoteColor } from '../types'
import { FinanceView } from './FinanceView'
import { AgendaEditor } from './AgendaEditor'
import { repeatSummary, isDoneOn, agendaColorHex } from '../lib/agenda'
import { addTemplate } from '../lib/templates'
import { clampParagraphSpacing } from '../lib/spacing'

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
// Latar halaman editor mengikuti warna catatan, seperti Google Keep.
const editorBg: Record<NoteColor, string> = {
  default: 'bg-slate-50 dark:bg-stone-950',
  red: 'bg-red-50 dark:bg-red-950/30',
  orange: 'bg-orange-50 dark:bg-orange-950/30',
  yellow: 'bg-yellow-50 dark:bg-yellow-950/30',
  green: 'bg-green-50 dark:bg-green-950/30',
  teal: 'bg-teal-50 dark:bg-teal-950/30',
  blue: 'bg-blue-50 dark:bg-blue-950/30',
  purple: 'bg-purple-50 dark:bg-purple-950/30',
  pink: 'bg-pink-50 dark:bg-pink-950/30',
  gray: 'bg-gray-100 dark:bg-gray-900',
}
const editorBarBg: Record<NoteColor, string> = {
  default: 'bg-slate-50/90 dark:bg-stone-950/90',
  red: 'bg-red-50/90 dark:bg-red-950/80',
  orange: 'bg-orange-50/90 dark:bg-orange-950/80',
  yellow: 'bg-yellow-50/90 dark:bg-yellow-950/80',
  green: 'bg-green-50/90 dark:bg-green-950/80',
  teal: 'bg-teal-50/90 dark:bg-teal-950/80',
  blue: 'bg-blue-50/90 dark:bg-blue-950/80',
  purple: 'bg-purple-50/90 dark:bg-purple-950/80',
  pink: 'bg-pink-50/90 dark:bg-pink-950/80',
  gray: 'bg-gray-100/90 dark:bg-gray-900/90',
}
const textColorOptions = [
  { value: '#1c1917', label: 'Hitam' }, { value: '#64748b', label: 'Abu-abu' }, { value: '#dc2626', label: 'Merah' },
  { value: '#ea580c', label: 'Oranye' }, { value: '#ca8a04', label: 'Kuning' }, { value: '#16a34a', label: 'Hijau' },
  { value: '#0d9488', label: 'Teal' }, { value: '#2563eb', label: 'Biru' }, { value: '#7c3aed', label: 'Ungu' },
  { value: '#db2777', label: 'Pink' },
]
const highlightOptions = [
  { value: '#fef08a', label: 'Kuning' }, { value: '#bbf7d0', label: 'Hijau' }, { value: '#bfdbfe', label: 'Biru' },
  { value: '#fbcfe8', label: 'Pink' }, { value: '#fed7aa', label: 'Oranye' }, { value: '#e9d5ff', label: 'Ungu' },
  { value: '#e7e5e4', label: 'Abu-abu' },
]

const initialTabFor = (n: Note): 'doc' | 'agenda' | 'media' => {
  if (n.finance) return 'media'
  return 'doc'
}

const roundBtn = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-stone-700 hover:bg-slate-200 dark:bg-stone-800 dark:text-amber-50 dark:hover:bg-stone-700'

function SheetItem({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-4 rounded-2xl px-3 py-3.5 text-left text-[15px] text-stone-800 hover:bg-slate-100 dark:text-amber-50 dark:hover:bg-stone-800">
      <span className="text-stone-600 dark:text-stone-300">{icon}</span>
      {label}
    </button>
  )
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
  const [paragraphSpacing, setParagraphSpacing] = useState(() => clampParagraphSpacing(note.paragraphSpacing))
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
  const [tagInput, setTagInput] = useState('')
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [sheet, setSheet] = useState<'add' | 'color' | 'more' | null>(null)
  const [morePanel, setMorePanel] = useState<'label' | 'folder' | null>(null)
  const [showFormat, setShowFormat] = useState(false)
  const editorApiRef = useRef<RichTextEditorApi | null>(null)
  const newFolderInputRef = useRef<HTMLInputElement>(null)
  const saveTimer = useRef<any>(null)
  // Simpan hanya bila pengguna benar-benar menulis/mengubah catatan.
  const dirtyRef = useRef(false)
  const markDirty = () => { dirtyRef.current = true }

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
    paragraphSpacing,
    attachments,
    finance,
    updatedAt: Date.now(),
  }), [note, title, content, contentHtml, agenda, folder, tags, color, pinned, paragraphSpacing, attachments, finance])

  useEffect(() => {
    if (!dirtyRef.current) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      if (!dirtyRef.current) return
      dirtyRef.current = false
      onSave(buildNote())
    }, 600)
    return () => clearTimeout(saveTimer.current)
  }, [buildNote, onSave])

  const addTag = () => {
    const t = tagInput.trim()
    if (t && !tags.includes(t)) { markDirty(); setTags([...tags, t]) }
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

  const handlePrint = async () => {
    const titleText = (title.trim() || 'Tanpa judul').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] as string))
    // Di aplikasi native, window.open bisa membuka jendela yang sulit ditutup.
    const isNative = (window as any).Capacitor?.isNativePlatform?.() === true
    if (isNative) {
      const titleText = title.trim() || 'Tanpa judul'
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${titleText}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:760px;margin:24px auto;padding:0 20px;color:#111;line-height:1.6;--para-space:${paragraphSpacing}}h1{font-size:1.6em;margin-bottom:12px}p{margin:calc(0.7em * var(--para-space,1)) 0}img{max-width:100%;height:auto}</style></head><body><h1>${titleText}</h1>${contentHtml || ''}</body></html>`
      try {
        await nativePrintHtml(html, titleText)
      } catch (e) {
        const msg = (e as { message?: string } | null)?.message || ''
        alert('Gagal mencetak: ' + msg)
      }
      return
    }
    const w = window.open('', '_blank')
    if (!w) { window.print(); return }
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${titleText}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:760px;margin:24px auto;padding:0 20px;color:#111;line-height:1.6;--para-space:${paragraphSpacing}}h1{font-size:1.6em;margin-bottom:12px}p{margin:calc(0.7em * var(--para-space,1)) 0}img{max-width:100%;height:auto}@media print{body{margin:0;max-width:none}}</style></head><body><h1>${titleText}</h1>${contentHtml || ''}</body></html>`)
    w.document.close()
    w.focus()
    setTimeout(() => { w.print() }, 400)
  }

  const handleShare = async () => {
    const titleText = title.trim() || 'Tanpa judul'
    const text = (contentHtml || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    const payload = { title: titleText, text: text.slice(0, 5000) }
    try {
      if (typeof navigator !== 'undefined' && typeof (navigator as any).share === 'function') {
        await (navigator as any).share(payload)
        return
      }
    } catch {
      // Pengguna membatalkan atau tidak didukung; lanjut ke fallback.
    }
    try {
      await navigator.clipboard.writeText(`${titleText}\n\n${payload.text}`)
      alert('Catatan disalin ke papan klip.')
    } catch {
      alert('Tidak bisa membagikan. Salin manual dari editor.')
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
      <div className={`min-h-screen flex flex-col ${editorBg[color]}`}>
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
            <article className="note-prose rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-stone-800 sm:p-7" style={{ '--para-space': paragraphSpacing } as React.CSSProperties} dangerouslySetInnerHTML={{ __html: contentHtml || '' }} />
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
                        <p className="text-xs text-stone-500 dark:text-stone-400">{a.kind === 'task' ? 'Tugas' : 'Acara'} · {a.date}{a.time ? ` ${a.time}` : ''}{a.location ? ` · ${a.location}` : ''}{a.alarmMinutes != null ? ` · alarm ${a.alarmMinutes} mnt${!a.time && a.alarmTime ? ` pukul ${a.alarmTime}` : ''}` : ''}{a.repeat ? ` · ${repeatSummary(a)}` : ''}</p>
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
    <div className={`min-h-screen flex flex-col ${editorBg[color]}`}>
      <header className={`sticky top-0 z-10 backdrop-blur-md ${editorBarBg[color]}`}>
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-2 py-2 sm:px-4">
          <button onClick={onBack} aria-label="Kembali ke beranda" title="Kembali ke beranda" className="shrink-0 rounded-full p-2.5 text-stone-700 hover:bg-slate-200 dark:text-amber-50 dark:hover:bg-stone-800">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex-1" />
          <button onClick={() => { markDirty(); setPinned(!pinned) }} aria-label="Pin" title={pinned ? 'Lepas pin' : 'Pin'} className={`shrink-0 rounded-2xl p-2.5 hover:bg-slate-200 dark:hover:bg-stone-800 ${pinned ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300' : 'bg-slate-100 text-stone-700 dark:bg-stone-800 dark:text-amber-50'}`}>
            <Pin className="h-5 w-5" />
          </button>
          <button onClick={() => setEditing(false)} aria-label="Mode baca" title="Mode baca" className="shrink-0 rounded-2xl bg-slate-100 p-2.5 text-stone-700 hover:bg-slate-200 dark:bg-stone-800 dark:text-amber-50 dark:hover:bg-stone-700">
            <BookOpen className="h-5 w-5" />
          </button>
          <button onClick={handlePrint} aria-label="Cetak PDF" title="Cetak / simpan PDF" className="shrink-0 rounded-2xl bg-slate-100 p-2.5 text-stone-700 hover:bg-slate-200 dark:bg-stone-800 dark:text-amber-50 dark:hover:bg-stone-700">
            <Printer className="h-5 w-5" />
          </button>
          <button onClick={handleShare} aria-label="Bagikan catatan" title="Bagikan catatan" className="shrink-0 rounded-2xl bg-slate-100 p-2.5 text-stone-700 hover:bg-slate-200 dark:bg-stone-800 dark:text-amber-50 dark:hover:bg-stone-700">
            <Share2 className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-28 pt-1 sm:px-5">
        {tab !== 'doc' && (
          <div className="mb-3 mt-1 flex w-fit max-w-full flex-wrap gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-stone-800">
            <button onClick={() => setTab('doc')} className="rounded-xl px-3 py-1.5 text-sm text-stone-600 dark:text-stone-300">Dokumen</button>
            <button onClick={() => setTab('agenda')} className={`rounded-xl px-3 py-1.5 text-sm ${tab === 'agenda' ? 'bg-white shadow dark:bg-stone-700 dark:text-amber-50' : 'text-stone-600 dark:text-stone-300'}`}>Agenda</button>
            <button onClick={() => setTab('media')} className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-sm ${tab === 'media' ? 'bg-white shadow dark:bg-stone-700 dark:text-amber-50' : 'text-stone-600 dark:text-stone-300'}`}>
              <Wallet className="h-4 w-4" /> Keuangan
              {(proofCount > 0 || finance) && <span className="rounded-full bg-indigo-500 px-1.5 text-[11px] text-white">{proofCount + (finance ? 1 : 0)}</span>}
            </button>
          </div>
        )}

        {tab === 'doc' ? (
          <>
            {isFinanceNote ? (
              <h1 className="py-2 text-2xl font-medium text-stone-900 dark:text-amber-50">Keuangan</h1>
            ) : (
              <input
                value={title}
                onChange={(e) => { markDirty(); setTitle(e.target.value) }}
                placeholder="Judul"
                aria-label="Judul catatan"
                spellCheck={false}
                autoCorrect="off"
                className="w-full bg-transparent py-2 text-2xl font-medium text-stone-900 outline-none placeholder:text-stone-400 dark:text-amber-50"
              />
            )}
            <div className="h-[calc(100vh-215px)]" style={{ '--para-space': paragraphSpacing } as React.CSSProperties}>
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center text-sm text-stone-500 dark:text-stone-300">
                    Memuat…
                  </div>
                }
              >
                <RichTextEditor
                  content={content}
                  compact
                  showToolbar={showFormat}
                  apiRef={editorApiRef}
                  paragraphSpacing={paragraphSpacing}
                  onParagraphSpacingChange={(v) => { markDirty(); setParagraphSpacing(clampParagraphSpacing(v)) }}
                  onChange={(json, html) => { markDirty(); setContent(json); setContentHtml(html) }}
                />
              </Suspense>
            </div>
          </>
        ) : tab === 'agenda' ? (
          <div className="min-h-[60vh] rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-stone-700 dark:bg-stone-900">
            <AgendaEditor agenda={agenda} onChange={(next) => { markDirty(); setAgenda(next) }} />
          </div>
        ) : (
          <div className="min-h-[60vh] rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-stone-700 dark:bg-stone-900">
            <NoteMediaPanel
              attachments={attachments}
              finance={finance}
              onAttachmentsChange={(next) => { markDirty(); setAttachments(next) }}
              onFinanceChange={(next) => { markDirty(); setFinance(next) }}
            />
          </div>
        )}
      </main>

      <div className={`fixed inset-x-0 bottom-0 z-20 border-t border-slate-200/70 backdrop-blur-md dark:border-stone-800 ${editorBarBg[color]}`} style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="mx-auto flex max-w-3xl items-center gap-1.5 px-3 py-2">
          <button type="button" onClick={() => { setTab('doc'); setSheet('add') }} aria-label="Tambah isi" title="Tambah isi" className={roundBtn}>
            <Plus className="h-5 w-5" />
          </button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setTab('doc'); setSheet('color') }} aria-label="Warna catatan" title="Warna" className={roundBtn}>
            <Palette className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => { setTab('doc'); setShowFormat((v) => !v) }} aria-label="Format teks" title="Format teks" aria-pressed={showFormat} className={`${roundBtn} ${showFormat ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300' : ''}`}>
            <span className="text-base font-semibold underline">A</span>
          </button>
          <div className="flex-1" />
          <button type="button" onClick={() => { setMorePanel(null); setSheet('more') }} aria-label="Menu lainnya" title="Lainnya" className={roundBtn}>
            <MoreVertical className="h-5 w-5" />
          </button>
        </div>
      </div>

      {sheet && (
        <div className="fixed inset-0 z-40 flex items-end bg-stone-950/40" role="presentation" onClick={() => { setSheet(null); setMorePanel(null) }}>
          <div
            className="max-h-[78vh] w-full overflow-y-auto rounded-t-3xl bg-white p-4 pb-10 shadow-2xl dark:bg-stone-900"
            role="dialog"
            aria-modal="true"
            aria-label={sheet === 'add' ? 'Tambah isi' : sheet === 'color' ? 'Warna catatan' : 'Menu lainnya'}
            onClick={(e) => e.stopPropagation()}
          >
            {sheet === 'add' && (
              <div className="space-y-1">
                <SheetItem icon={<Camera className="h-5 w-5" />} label="Ambil foto" onClick={() => { setSheet(null); editorApiRef.current?.captureImage() }} />
                <SheetItem icon={<ImageIcon className="h-5 w-5" />} label="Tambahkan gambar" onClick={() => { setSheet(null); editorApiRef.current?.pickImage() }} />
                <SheetItem icon={<Mic className="h-5 w-5" />} label="Rekaman suara jadi teks" onClick={() => { setSheet(null); editorApiRef.current?.toggleListening() }} />
                <SheetItem icon={<CheckSquare className="h-5 w-5" />} label="Kotak centang" onClick={() => { setSheet(null); editorApiRef.current?.toggleTaskList() }} />
              </div>
            )}
            {sheet === 'color' && (
              <div>
                <h2 className="mb-3 px-2 text-base font-semibold text-stone-900 dark:text-amber-50">Warna</h2>
                <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-stone-400">Warna catatan</p>
                <div className="mb-4 flex flex-wrap gap-3 px-2">
                  {colorOptions.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => { markDirty(); setColor(c); setSheet(null) }}
                      aria-label={`Warna ${c}`}
                      title={c}
                      className={`flex h-10 w-10 items-center justify-center rounded-full ring-2 ${color === c ? 'ring-stone-900 dark:ring-white' : 'ring-transparent'}`}
                      style={{ background: c === 'default' ? '#f1f5f9' : colorHex[c] }}
                    >
                      {color === c && <Check className={`h-5 w-5 ${c === 'default' ? 'text-stone-700' : 'text-white'}`} />}
                    </button>
                  ))}
                </div>
                <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-stone-400">Warna tulisan</p>
                <div className="mb-4 flex flex-wrap items-center gap-3 px-2">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { editorApiRef.current?.setTextColor(null); setSheet(null) }}
                    aria-label="Warna tulisan otomatis"
                    title="Otomatis"
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-xs font-semibold text-stone-600 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200"
                  >A</button>
                  {textColorOptions.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => { editorApiRef.current?.setTextColor(c.value); setSheet(null) }}
                      aria-label={`Warna tulisan ${c.label}`}
                      title={c.label}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-base font-bold"
                      style={{ color: c.value, background: '#f8fafc' }}
                    >A</button>
                  ))}
                </div>
                <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-stone-400">Warna latar teks</p>
                <div className="flex flex-wrap items-center gap-3 px-2">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { editorApiRef.current?.setTextHighlight(null); setSheet(null) }}
                    aria-label="Tanpa warna latar teks"
                    title="Tanpa latar"
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-stone-500 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200"
                  ><X className="h-4 w-4" /></button>
                  {highlightOptions.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => { editorApiRef.current?.setTextHighlight(c.value); setSheet(null) }}
                      aria-label={`Warna latar ${c.label}`}
                      title={c.label}
                      className="h-9 w-9 rounded-full border border-stone-200 dark:border-stone-600"
                      style={{ background: c.value }}
                    />
                  ))}
                </div>
              </div>
            )}
            {sheet === 'more' && (
              <div className="space-y-1">
                <SheetItem icon={<Tag className="h-5 w-5" />} label="Label" onClick={() => setMorePanel(morePanel === 'label' ? null : 'label')} />
                {morePanel === 'label' && (
                  <div className="px-2 pb-2">
                    <div className="mb-2 flex gap-2">
                      <input
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag() } }}
                        placeholder="Tambah label..."
                        className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50"
                      />
                      <button type="button" onClick={addTag} className="rounded-xl bg-indigo-500 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-600">Tambah</button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {tags.length === 0 && <span className="text-xs text-stone-400">Belum ada label.</span>}
                      {tags.map((t) => (
                        <span key={t} className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-1 text-xs text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200">
                          {t}
                          <button type="button" onClick={() => { markDirty(); setTags(tags.filter((x) => x !== t)) }} aria-label={`Hapus label ${t}`} className="hover:text-red-500"><X className="h-3.5 w-3.5" /></button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <SheetItem icon={<Folder className="h-5 w-5" />} label="Folder" onClick={() => setMorePanel(morePanel === 'folder' ? null : 'folder')} />
                {morePanel === 'folder' && (
                  <div className="flex items-center gap-2 px-2 pb-2">
                    <select
                      value={folder}
                      onChange={(e) => { markDirty(); setFolder(e.target.value) }}
                      title="Folder"
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50"
                    >
                      <option value="">Tanpa folder</option>
                      {folderOptions.map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                    <button type="button" onClick={() => { setSheet(null); addFolder() }} title="Folder baru" aria-label="Folder baru" className="rounded-xl bg-slate-100 p-2 hover:bg-slate-200 dark:bg-stone-800 dark:hover:bg-stone-700">
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                )}
                <SheetItem icon={<CheckSquare className="h-5 w-5" />} label="Agenda" onClick={() => { setTab('agenda'); setSheet(null); setMorePanel(null) }} />
                <SheetItem icon={<Wallet className="h-5 w-5" />} label="Keuangan" onClick={() => { setTab('media'); setSheet(null); setMorePanel(null) }} />
                <SheetItem icon={<BookOpen className="h-5 w-5" />} label="Mode baca" onClick={() => { setSheet(null); setMorePanel(null); setEditing(false) }} />
                <SheetItem icon={<Printer className="h-5 w-5" />} label="Cetak PDF" onClick={() => { setSheet(null); setMorePanel(null); void handlePrint() }} />
                <SheetItem icon={<Bookmark className="h-5 w-5" />} label="Simpan sebagai template" onClick={() => { setSheet(null); setMorePanel(null); handleSaveTemplate() }} />
              </div>
            )}
          </div>
        </div>
      )}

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