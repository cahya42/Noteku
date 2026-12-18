import { useState, type DragEvent } from 'react'
import { createPortal } from 'react-dom'
import { Pin, Trash2, Tag, Folder, MoreVertical, Check, Plus, Pencil, X, Image as ImageIcon, Wallet, Bell, Archive, ArchiveRestore, Mic } from 'lucide-react'
import type { Note, NoteColor } from '../types'
import { highlightText } from './Highlight'
import { formatRupiah } from '../lib/image'
import { clampParagraphSpacing } from '../lib/spacing'
import { financeEntries, financeDueItems } from './NoteMediaPanel'

const colorMap: Record<NoteColor, string> = {
  default: 'bg-amber-50/90 dark:bg-stone-800/90 backdrop-blur',
  red: 'bg-red-100 dark:bg-red-900/40',
  orange: 'bg-orange-100 dark:bg-orange-900/40',
  yellow: 'bg-yellow-100 dark:bg-yellow-900/40',
  green: 'bg-green-100 dark:bg-green-900/40',
  teal: 'bg-teal-100 dark:bg-teal-900/40',
  blue: 'bg-blue-100 dark:bg-blue-900/40',
  purple: 'bg-purple-100 dark:bg-purple-900/40',
  pink: 'bg-pink-100 dark:bg-pink-900/40',
  gray: 'bg-gray-100 dark:bg-gray-800',
}

interface Props {
  note: Note
  folders: string[]
  searchQuery?: string
  layout?: 'tiles' | 'list' | 'compact'
  onOpen: (id: string) => void
  onPin: (id: string, pinned: boolean) => void
  onArchive?: (id: string, archived: boolean) => void
  onDelete: (id: string) => void
  onMove: (id: string, folder: string) => void
  onAddFolder: (name: string) => void
  onRenameFolder: (from: string, to: string) => void
  onDeleteFolder: (name: string) => void
}

export function NoteCard({
  note, folders, searchQuery = '', layout = 'tiles', onOpen, onPin, onArchive, onDelete, onMove, onAddFolder, onRenameFolder, onDeleteFolder,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [newFolder, setNewFolder] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  // Pratinjau mempertahankan batas paragraf agar jarak paragraf catatan juga terlihat.
  const rawText = (note.contentHtml || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h[1-6]|blockquote|div|tr)>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
  const currentFolder = (note.folder ?? '').trim()

  const pick = (name: string) => {
    onMove(note.id, name)
    setMenuOpen(false)
  }

  const addFolder = () => {
    const name = newFolder.trim()
    if (!name) return
    onAddFolder(name)
    onMove(note.id, name)
    setNewFolder('')
    setMenuOpen(false)
  }

  const startRename = (name: string) => {
    setConfirmDelete(null)
    setEditing(name)
    setRenameValue(name)
  }

  const submitRename = () => {
    if (!editing) return
    const to = renameValue.trim()
    if (to && to !== editing) onRenameFolder(editing, to)
    setEditing(null)
  }

  const removeFolder = (name: string) => {
    onDeleteFolder(name)
    setConfirmDelete(null)
    setEditing(null)
  }

  const thumb = note.attachments?.find((a) => a.kind === 'payment')?.dataUrl ?? (() => {
    const m = (note.contentHtml || '').match(/<img[^>]+src="([^"]+)"/i)
    return m?.[1]?.startsWith('data:image') ? m[1] : undefined
  })()
  const q = searchQuery.trim().toLowerCase()
  const snippet = (() => {
    const flat = rawText.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
    if (!q) return flat
    const at = flat.toLowerCase().indexOf(q)
    if (at < 0) return flat
    const start = Math.max(0, at - 60)
    const end = Math.min(flat.length, at + q.length + 120)
    return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`
  })()
  const paraSpace = clampParagraphSpacing(note.paragraphSpacing)
  const previewParagraphs = snippet
    .split(/\n{2,}/)
    .map((s) => s.replace(/\n/g, ' ').trim())
    .filter(Boolean)
  const financeTitle = 'Keuangan'
  const entries = financeEntries(note.finance)
  const entryCount = entries.filter((e) => e.amount > 0 || e.note.trim()).length
  const netAmount = entries.reduce((s, e) => s + (e.type === 'income' ? (e.amount || 0) : -(e.amount || 0)), 0)
  const dueItems = financeDueItems(note.finance)
  const nearestDue = dueItems[0]
  // Catatan keuangan selalu tampil dengan judul "Keuangan" di beranda.
  const displayTitle = note.finance ? financeTitle : note.title || 'Tanpa judul'
  const proofCount = (note.attachments ?? []).filter((a) => a.kind === 'payment').length
  const audioCount = (note.attachments ?? []).filter((a) => a.kind === 'audio').length
  const docImages = (note.contentHtml || '').match(/<img[^>]+src=/gi)?.length ?? 0
  const isTile = layout === 'tiles'
  const isList = layout === 'list'

  const onDragStart = (e: DragEvent) => {
    e.dataTransfer.setData('text/plain', note.id)
    e.dataTransfer.effectAllowed = 'move'
    setDragging(true)
  }
  const onDragEnd = () => setDragging(false)

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(note.id)}
      className={`group relative ${
        isTile ? 'flex h-full w-full min-w-0 flex-col overflow-hidden break-inside-avoid p-2' : 'mb-2'
      } ${isTile ? '' : 'min-w-0'} cursor-pointer rounded-2xl border border-slate-200/70 dark:border-slate-700/70 ${
        isList ? 'p-3' : isTile ? '' : 'p-4'
      } shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition ${colorMap[note.color]} ${dragging ? 'opacity-50' : ''}`}
    >
      <div className='flex items-start gap-1.5'>
        <h3 className={`min-w-0 flex-1 font-semibold text-stone-900 dark:text-amber-50 mb-1 ${isTile ? 'text-[13px] leading-snug line-clamp-3 break-words' : 'line-clamp-2'}`}>
          {highlightText(displayTitle, searchQuery)}
        </h3>
        {note.pinned && !isTile && <Pin className='mt-1 h-4 w-4 shrink-0 fill-indigo-500 text-indigo-500' aria-label='Disematkan' />}
        {!isTile && (
          <button
            onClick={(e) => { e.stopPropagation(); setMenuOpen((open) => !open) }}
            className='shrink-0 rounded-lg bg-white/70 p-1.5 shadow-sm hover:bg-slate-200/90 dark:bg-stone-900/50 dark:hover:bg-slate-700'
            title='Menu catatan'
            aria-label='Menu catatan'
            aria-expanded={menuOpen}
          >
            <MoreVertical className='h-5 w-5' />
          </button>
        )}
      </div>
      {thumb && (  <img src={thumb} alt='' className={`mb-2 rounded-xl object-cover ${isList ? 'max-h-28 w-full' : layout === 'compact' ? 'max-h-24 w-full' : isTile ? 'max-h-16 w-full' : 'max-h-40 w-full'}`} loading='lazy' />
      )}      {note.finance && entryCount > 0 && (
        <p className={`mb-1.5 flex flex-wrap items-center gap-1 font-semibold ${isTile ? 'text-[13px] leading-tight' : 'text-sm'} ${netAmount < 0 ? 'text-red-600 dark:text-red-300' : 'text-emerald-600 dark:text-emerald-300'}`}>
          <Wallet className={isTile ? 'h-[18px] w-[18px] shrink-0' : 'h-4 w-4 shrink-0'} />
          <span className={isTile ? 'min-w-0 truncate' : ''}>{netAmount < 0 ? '−' : '+'}{formatRupiah(Math.abs(netAmount))}</span>
          <span className={`font-normal text-stone-700 dark:text-stone-200 ${isTile ? 'min-w-0 truncate' : ''}`}>· {highlightText(financeTitle, searchQuery)}{entryCount > 1 ? ` (${entryCount} baris)` : ''}</span>
        </p>
      )}
      {nearestDue && (
        <p className={`mb-1.5 flex items-center gap-1 ${isTile ? 'text-[13px]' : 'text-xs'} ${nearestDue.days < 0 ? 'font-semibold text-red-600 dark:text-red-300' : 'text-amber-600 dark:text-amber-300'}`}>
          <Bell className={isTile ? 'h-4 w-4 shrink-0' : 'h-3.5 w-3.5 shrink-0'} />
          <span className='min-w-0 truncate'>{nearestDue.entry.note || nearestDue.entry.merchant || nearestDue.entry.category || 'Jatuh tempo'} · {nearestDue.days < 0 ? `lewat ${-nearestDue.days} hari` : nearestDue.days === 0 ? 'hari ini' : `${nearestDue.days} hari lagi`} · {nearestDue.entry.dueDate}</span>
        </p>
      )}


      {menuOpen && createPortal(
        <div onClick={(e) => e.stopPropagation()}>
          <div className='fixed inset-0 z-30' onClick={() => setMenuOpen(false)} />
          <div className='fixed left-1/2 top-20 z-40 w-60 max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 text-left shadow-xl dark:border-slate-700 dark:bg-stone-800'>
            <p className='px-2 py-1 text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400'>
              Folder
            </p>
            <div className='max-h-52 overflow-y-auto'>
              <button
                onClick={() => pick('')}
                className='flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-stone-700 hover:bg-amber-50 dark:text-amber-100 dark:hover:bg-stone-700'
              >
                <span className='flex-1 truncate'>Tanpa folder</span>
                {!currentFolder && <Check className='h-4 w-4 shrink-0 text-indigo-500' />}
              </button>
              {folders.map((f) => (
                <div key={f} className='rounded-lg hover:bg-amber-50 dark:hover:bg-stone-700'>
                  {editing === f ? (
                    <form
                      onSubmit={(e) => { e.preventDefault(); submitRename() }}
                      className='flex items-center gap-1 px-1 py-1'
                    >
                      <input
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        placeholder='Nama folder'
                        className='min-w-0 flex-1 rounded-lg bg-stone-100 px-2 py-1 text-xs text-stone-800 outline-none focus:ring-2 focus:ring-indigo-500 dark:bg-stone-700 dark:text-amber-50'
                      />
                      <button
                        type='submit'
                        disabled={!renameValue.trim()}
                        title='Simpan nama'
                        aria-label='Simpan nama folder'
                        className='rounded-lg bg-indigo-500 p-1 text-white hover:bg-indigo-600 disabled:opacity-40'
                      >
                        <Check className='h-3.5 w-3.5' />
                      </button>
                      <button
                        type='button'
                        onClick={() => setEditing(null)}
                        title='Batal'
                        aria-label='Batal ganti nama'
                        className='rounded-lg p-1 text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-600'
                      >
                        <X className='h-3.5 w-3.5' />
                      </button>
                    </form>
                  ) : confirmDelete === f ? (
                    <div className='px-2 py-1'>
                      <p className='text-xs text-stone-600 dark:text-stone-300'>
                        Hapus folder "{f}"? Catatan tetap ada.
                      </p>
                      <div className='mt-1 flex gap-1'>
                        <button
                          onClick={() => removeFolder(f)}
                          className='rounded-lg bg-red-500 px-2 py-0.5 text-xs font-medium text-white hover:bg-red-600'
                        >
                          Hapus
                        </button>
                        <button
                          onClick={() => setConfirmDelete(null)}
                          className='rounded-lg px-2 py-0.5 text-xs text-stone-600 hover:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-600'
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className='flex items-center gap-0.5'>
                      <button
                        onClick={() => pick(f)}
                        className='flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-stone-700 dark:text-amber-100'
                      >
                        <Folder className='h-3.5 w-3.5 shrink-0 text-stone-400' />
                        <span className='flex-1 truncate'>{f}</span>
                        {currentFolder === f && <Check className='h-4 w-4 shrink-0 text-indigo-500' />}
                      </button>
                      <button
                        onClick={() => startRename(f)}
                        title='Ganti nama folder'
                        aria-label={`Ganti nama folder ${f}`}
                        className='rounded-lg p-1 text-stone-500 hover:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-600'
                      >
                        <Pencil className='h-3.5 w-3.5' />
                      </button>
                      <button
                        onClick={() => setConfirmDelete(f)}
                        title='Hapus folder'
                        aria-label={`Hapus folder ${f}`}
                        className='rounded-lg p-1 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/40'
                      >
                        <Trash2 className='h-3.5 w-3.5' />
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {folders.length === 0 && (
                <p className='px-2 py-1 text-xs text-stone-400'>Belum ada folder.</p>
              )}
            </div>
            <form
              onSubmit={(e) => { e.preventDefault(); addFolder() }}
              className='mt-1 flex items-center gap-1 border-t border-slate-200 px-1 pt-1 dark:border-slate-700'
            >
              <input
                value={newFolder}
                onChange={(e) => setNewFolder(e.target.value)}
                placeholder='Folder baru...'
                className='min-w-0 flex-1 rounded-lg bg-stone-100 px-2 py-1.5 text-xs text-stone-800 outline-none focus:ring-2 focus:ring-indigo-500 dark:bg-stone-700 dark:text-amber-50'
              />
              <button
                type='submit'
                disabled={!newFolder.trim()}
                title='Tambah folder'
                aria-label='Tambah folder'
                className='rounded-lg bg-indigo-500 p-1.5 text-white hover:bg-indigo-600 disabled:opacity-40'
              >
                <Plus className='h-3.5 w-3.5' />
              </button>
            </form>
          </div>
        </div>
      , document.body)}

      {audioCount > 0 && !snippet ? (
        <p className={`inline-flex items-center gap-1.5 font-medium text-indigo-600 dark:text-indigo-300 ${isTile ? 'text-[13px] leading-snug' : 'text-sm'}`}>
          <Mic className={isTile ? 'h-4 w-4 shrink-0' : 'h-3.5 w-3.5 shrink-0'} /> Rekaman suara
        </p>
      ) : (
        <div
          className={`overflow-hidden text-stone-700 dark:text-amber-100/80 break-words ${isTile ? 'text-[13px] leading-snug max-h-[3.5rem]' : 'text-sm'} ${layout === 'compact' ? 'max-h-[2.5rem]' : isList ? 'max-h-[4rem]' : isTile ? '' : 'max-h-[5rem]'}`}
          style={{ '--para-space': paraSpace } as React.CSSProperties}
        >
          {previewParagraphs.length === 0 ? (
            <p>{'Catatan kosong'}</p>
          ) : (
            previewParagraphs.map((p, i) => (
              <p
                key={i}
                className='break-words'
                style={{ marginBottom: 'calc(0.45em * var(--para-space, 1))' }}
              >
                {highlightText(p, searchQuery)}
              </p>
            ))
          )}
        </div>
      )}
      {note.folder && !isTile && (
        <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-stone-200/70 px-2 py-0.5 text-xs text-stone-700 dark:bg-stone-700 dark:text-stone-200">
          <Folder className="h-3 w-3" />{highlightText(note.folder, searchQuery)}
        </span>
      )}
      {(proofCount > 0 || docImages > 0) && (
        <span className={`mt-2 ml-1 inline-flex items-center gap-1 rounded-full bg-white/70 px-2 py-0.5 ${isTile ? 'text-[13px]' : 'text-xs'} text-stone-600 dark:bg-stone-700 dark:text-stone-200`}>
          <ImageIcon className={isTile ? 'h-4 w-4' : 'h-3 w-3'} />{proofCount > 0 ? `${proofCount} bukti bayar` : `${docImages} gambar dokumen`}
        </span>
      )}
      {note.tags.length > 0 && !isTile && (
        <div className="flex flex-wrap gap-1 mt-2">
          {note.tags.map((t) => (
            <span key={t} className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
              <Tag className="w-3 h-3" />{t}
            </span>
          ))}
        </div>
      )}
      <div className={isTile ? 'mt-auto grid shrink-0 grid-cols-[repeat(4,minmax(0,1fr))] gap-1 pt-1.5' : 'absolute bottom-2 right-3 flex gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100'}
        aria-label={note.pinned ? 'Lepas sematan' : 'Sematkan catatan'}
      >
        {isTile && (
          <button
            onClick={(e) => { e.stopPropagation(); setMenuOpen((open) => !open) }}
            className='inline-flex w-full min-w-0 items-center justify-center rounded-lg p-2 text-stone-600 hover:bg-stone-900/5 dark:text-stone-300 dark:hover:bg-white/10'
            title='Menu catatan'
            aria-label='Menu catatan'
            aria-expanded={menuOpen}
          >
            <MoreVertical className='h-[18px] w-[18px] shrink-0' />
          </button>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); onPin(note.id, !note.pinned) }}
          className={`${isTile ? 'inline-flex w-full min-w-0 items-center justify-center rounded-lg p-2 text-stone-600 hover:bg-stone-900/5 dark:text-stone-300 dark:hover:bg-white/10' : 'p-1.5'} rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 ${note.pinned ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-200' : ''}`}
          title={note.pinned ? 'Lepas sematan' : 'Sematkan'}
          aria-label={note.pinned ? 'Lepas sematan' : 'Sematkan catatan'}
          aria-pressed={note.pinned}
        >
          <Pin className={isTile ? 'w-[18px] h-[18px] shrink-0' : 'w-4 h-4'} />
        </button>
        {onArchive && (
          <button
            onClick={(e) => { e.stopPropagation(); onArchive(note.id, !note.archived) }}
            className={`${isTile ? 'inline-flex w-full min-w-0 items-center justify-center rounded-lg p-2 text-stone-600 hover:bg-stone-900/5 dark:text-stone-300 dark:hover:bg-white/10' : 'p-1.5'} rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 ${note.archived ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-200' : ''}`}
            title={note.archived ? 'Kembalikan dari arsip' : 'Arsipkan'}
            aria-label={note.archived ? 'Kembalikan dari arsip' : 'Arsipkan catatan'}
            aria-pressed={Boolean(note.archived)}
          >
            {note.archived ? <ArchiveRestore className={isTile ? 'w-[18px] h-[18px] shrink-0' : 'w-4 h-4'} /> : <Archive className={isTile ? 'w-[18px] h-[18px] shrink-0' : 'w-4 h-4'} />}
          </button>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); onDelete(note.id) }}
          className={`${isTile ? 'inline-flex w-full min-w-0 items-center justify-center rounded-lg p-2 text-stone-600 hover:bg-stone-900/5 dark:text-stone-300 dark:hover:bg-white/10' : 'p-1.5'} rounded-lg hover:bg-red-200 dark:hover:bg-red-900/40 text-red-600`}
          title="Hapus"
        >
          <Trash2 className={isTile ? 'w-[18px] h-[18px] shrink-0' : 'w-4 h-4'} />
        </button>
      </div>
    </div>
  )
}
