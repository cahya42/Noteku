import { useEffect, useMemo, useState, lazy, Suspense } from 'react'
import { useNotes } from './hooks/useNotes'
import { useFolders } from './hooks/useFolders'
import { Dashboard } from './components/Dashboard'
import { useUIStore } from './store/useStore'
import type { Note, NoteColor } from './types'
import { db, deleteFolder, renameFolder, saveFolder } from './lib/db'
import { getOwner, setOwner as saveOwner } from './lib/owner'
import type { ImportPayload } from './lib/export'
import { plainTextToHtml } from './lib/text'
import { getPinSalt, hasPin, setPin, verifyPin } from './lib/pin'
import { markDoneOn } from './lib/agenda'
import { registerAlarmActionHandler } from './lib/reminders'

const NoteEditor = lazy(() =>
  import('./components/NoteEditor').then((m) => ({ default: m.NoteEditor }))
)

function safeNote(raw: Note): Note {
  return {
    id: raw.id || crypto.randomUUID(),
    title: raw.title ?? '',
    content: raw.content ?? { type: 'doc', content: [{ type: 'paragraph' }] },
    contentHtml: raw.contentHtml ?? '',
    agenda: Array.isArray((raw as any).agenda) ? (raw as any).agenda : [],
    folder: (raw.folder ?? '').trim(),
    tags: raw.tags ?? [],
    color: raw.color ?? 'default',
    pinned: Boolean(raw.pinned),
    attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
    finance: raw.finance
      ? {
          type: raw.finance.type === 'income' ? 'income' : 'expense',
          title: String(raw.finance.title ?? ''),
          amount: Number(raw.finance.amount) || 0,
          category: String(raw.finance.category ?? ''),
          date: String(raw.finance.date ?? ''),
          merchant: String(raw.finance.merchant ?? ''),
          ...(raw.finance.dueDate ? { dueDate: String(raw.finance.dueDate) } : {}),
          ...(raw.finance.paid !== undefined ? { paid: Boolean(raw.finance.paid) } : {}),
          ...(Array.isArray((raw.finance as any).entries)
            ? {
                entries: ((raw.finance as any).entries as any[]).map((e: any, i: number) => ({
                  id: String(e?.id ?? `impor-${i}`),
                  note: String(e?.note ?? ''),
                  type: e?.type === 'income' ? 'income' : 'expense',
                  amount: Number(e?.amount) || 0,
                  category: String(e?.category ?? ''),
                  date: String(e?.date ?? ''),
                  merchant: String(e?.merchant ?? ''),
                  ...(e?.dueDate ? { dueDate: String(e.dueDate) } : {}),
                  ...(e?.paid !== undefined ? { paid: Boolean(e.paid) } : {}),
                  ...(e?.attachmentId ? { attachmentId: String(e.attachmentId) } : {}),
                })),
              }
            : {}),
        }
      : null,
    archived: Boolean((raw as any).archived),
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  }
}

export default function App() {
  const { notes, refresh, createNote, updateNote, removeNote } = useNotes()
  const { folders: storedFolders, addFolder, refresh: refreshFolders } = useFolders()
  const [openId, setOpenId] = useState<string | null>(null)
  const [openEditing, setOpenEditing] = useState(false)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [owner, setOwnerState] = useState<string>(() => getOwner())
  const dark = useUIStore((s) => s.dark)
  const [locked, setLocked] = useState<boolean>(() => hasPin())
  const [pinInput, setPinInput] = useState('')
  const [pinError, setPinError] = useState<string | null>(null)
  const [pinSetupOpen, setPinSetupOpen] = useState(false)
  const [pinSetup, setPinSetup] = useState('')
  const [pinConfirm, setPinConfirm] = useState('')
  const [pinSetupError, setPinSetupError] = useState<string | null>(null)
  const [pinChangeOpen, setPinChangeOpen] = useState(false)
  const [pinOld, setPinOld] = useState('')
  const [pinNext, setPinNext] = useState('')
  const [pinNext2, setPinNext2] = useState('')
  const [pinChangeError, setPinChangeError] = useState<string | null>(null)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  // Aksi "Tandai selesai" dari notifikasi alarm: tandai kemunculan tanggal itu saja.
  useEffect(() => {
    let cleanup: (() => void) | null = null
    let cancelled = false
    void registerAlarmActionHandler(async ({ noteId, itemId, date }) => {
      const note = await db.notes.get(noteId)
      if (!note) return
      const agenda = (note.agenda ?? []).map((it) => (it.id === itemId ? markDoneOn(it, date) : it))
      await updateNote(noteId, { agenda })
    })
      .then((fn) => {
        if (cancelled) fn()
        else cleanup = fn
      })
      .catch(() => {})
    return () => {
      cancelled = true
      cleanup?.()
    }
  }, [updateNote])

  const openNote = notes.find((n) => n.id === openId)

  const handleSetOwner = (name: string) => {
    setOwnerState(saveOwner(name))
  }

  const rememberFolder = async (name: string) => {
    const clean = name.trim()
    if (clean) {
      await saveFolder(clean)
      await refreshFolders()
    }
  }

  const handleCreate = async () => {
    const n = await createNote()
    setOpenEditing(true)
    setOpenId(n.id)
  }

  const handleQuickCreate = async (title: string, body: string, color: NoteColor, folder: string, pinned = false) => {
    const html = plainTextToHtml(body)
    await rememberFolder(folder)
    await createNote({ title, content: html, contentHtml: html, color, folder: folder.trim(), pinned })
  }

  const handleImportText = async (title: string, html: string, folder: string) => {
    await rememberFolder(folder)
    await createNote({ title, content: html, contentHtml: html, folder: folder.trim() })
  }

  const folders = useMemo(() => {
    const set = new Set<string>(storedFolders)
    notes.forEach((n) => {
      const name = (n.folder ?? '').trim()
      if (name) set.add(name)
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [notes, storedFolders])

  const handlePin = async (id: string, pinned: boolean) => {
    await updateNote(id, { pinned })
  }

  const handleArchive = async (id: string, archived: boolean) => {
    await updateNote(id, { archived })
  }

  const unlock = () => {
    if (!verifyPin(pinInput)) {
      setPinError('PIN salah. Coba lagi.')
      return
    }
    setLocked(false)
    setPinInput('')
    setPinError(null)
  }

  const saveNewPin = () => {
    if (pinSetup.length < 4) { setPinSetupError('PIN minimal 4 digit.'); return }
    if (pinSetup !== pinConfirm) { setPinSetupError('PIN dan ulangan tidak sama.'); return }
    setPin(pinSetup)
    setPinSetup('')
    setPinConfirm('')
    setPinSetupError(null)
    setPinSetupOpen(false)
    setLocked(false)
  }

  const changePin = () => {
    if (!verifyPin(pinOld)) { setPinChangeError('PIN lama salah.'); return }
    if (pinNext.length < 4) { setPinChangeError('PIN baru minimal 4 digit.'); return }
    if (pinNext !== pinNext2) { setPinChangeError('PIN baru dan ulangan tidak sama.'); return }
    setPin(pinNext)
    setPinOld('')
    setPinNext('')
    setPinNext2('')
    setPinChangeError(null)
    setPinChangeOpen(false)
  }

  const handleMoveNote = async (id: string, folder: string) => {
    await rememberFolder(folder)
    await updateNote(id, { folder: folder.trim() })
  }

  const handleAddFolder = async (name: string) => {
    await addFolder(name)
  }

  const handleRenameFolder = async (from: string, to: string) => {
    await renameFolder(from, to)
    await refreshFolders()
    await refresh()
  }

  const handleDeleteFolder = async (name: string) => {
    await deleteFolder(name)
    await refreshFolders()
    await refresh()
  }

  const handleDelete = async (id: string) => {
    setPendingDeleteId(id)
  }

  const confirmDeleteNote = async () => {
    const id = pendingDeleteId
    setPendingDeleteId(null)
    if (!id) return
    await removeNote(id)
    if (openId === id) setOpenId(null)
  }

  const handleSave = async (note: Note) => {
    await rememberFolder(note.folder)
    await updateNote(note.id, note)
  }

  // Merge a JSON file into local data. The newest updatedAt wins, so a file
  // from another device fills gaps without overwriting newer local edits.
  const handleImport = async (payload: ImportPayload): Promise<string> => {
    let changed = 0
    let skipped = 0
    let deleted = 0
    await db.transaction('rw', db.notes, db.tombstones, db.folders, async () => {
      for (const name of payload.folders) await saveFolder(name)

      for (const raw of payload.notes) {
        const note = safeNote(raw)
        if (note.folder) await saveFolder(note.folder)
        const tomb = await db.tombstones.get(note.id)
        if (tomb && tomb.deletedAt >= note.updatedAt) {
          skipped++
          continue
        }
        const existing = await db.notes.get(note.id)
        if (!existing || note.updatedAt > existing.updatedAt) {
          await db.notes.put(note)
          if (tomb) await db.tombstones.delete(note.id)
          changed++
        } else {
          skipped++
        }
      }

      for (const tomb of payload.tombstones) {
        const existing = await db.notes.get(tomb.id)
        if (existing && existing.updatedAt > tomb.deletedAt) continue
        const localTomb = await db.tombstones.get(tomb.id)
        if (existing) {
          await db.notes.delete(tomb.id)
          deleted++
        }
        if (!localTomb || tomb.deletedAt > localTomb.deletedAt) {
          await db.tombstones.put(tomb)
        }
      }
    })
    await refreshFolders()
    await refresh()
    return `Gabung selesai. ${changed} catatan ditambah atau diubah, ${skipped} dilewati, ${deleted} terhapus dari file.`
  }

  if (locked) {
    return (
      <div className='flex min-h-screen items-center justify-center bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 p-4 dark:from-stone-900 dark:via-amber-950 dark:to-stone-900'>
        <div className='w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900' role='dialog' aria-modal='true' aria-label='Kunci aplikasi'>
          <h2 className='mb-1 text-lg font-semibold text-stone-900 dark:text-amber-50'>Noteku terkunci</h2>
          <p className='mb-4 text-sm leading-snug text-stone-500 dark:text-stone-400'>Masukkan PIN untuk membuka catatan di perangkat ini. PIN lupa tidak dapat dipulihkan dari aplikasi, karena data tetap lokal.</p>
          <label className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400' htmlFor='unlock-pin'>PIN</label>
          <input id='unlock-pin' type='password' inputMode='numeric' autoFocus value={pinInput} onChange={(e) => setPinInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') unlock() }} placeholder='PIN' className='mb-3 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50' />
          {pinError && <p className='mb-3 text-sm text-red-600' role='alert'>{pinError}</p>}
          <button onClick={unlock} disabled={!pinInput} className='w-full rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50'>Buka aplikasi</button>
          <p className='mt-3 text-center text-xs text-stone-400'>Salt tersimpan lokal: {getPinSalt()?.slice(0, 8) ?? ''}…</p>
        </div>
      </div>
    )
  }

  if (openNote) {
    return (
      <>
      <Suspense
        fallback={
          <div className='flex min-h-screen items-center justify-center bg-amber-50 text-sm text-stone-600 dark:bg-stone-900 dark:text-amber-100'>
            Memuat editor…
          </div>
        }
      >
        <NoteEditor
          key={openNote.id}
          note={openNote}
          folders={folders}
          onAddFolder={(name) => void handleAddFolder(name)}
          onBack={() => setOpenId(null)}
          onSave={handleSave}
          startEditing={openEditing}
        />
      </Suspense>
      {pendingDeleteId && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Hapus catatan'>
          <div className='w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-800'>
            <h2 className='text-lg font-semibold text-stone-900 dark:text-amber-50'>Hapus catatan ini?</h2>
            <p className='mt-2 text-sm leading-snug text-stone-500 dark:text-stone-400'>Catatan yang dihapus tidak bisa kembali.</p>
            <div className='mt-4 flex gap-2'>
              <button onClick={() => setPendingDeleteId(null)} className='flex-1 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'>Batal</button>
              <button onClick={() => void confirmDeleteNote()} className='flex-1 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-600'>Hapus</button>
            </div>
          </div>
        </div>
      )}
      </>
    )
  }

  return (
    <>
    <Dashboard
      notes={notes}
      folders={folders}
      owner={owner}
      onSetOwner={handleSetOwner}
      onCreate={handleCreate}
      onQuickCreate={handleQuickCreate}
      onOpen={(id) => { setOpenEditing(false); setOpenId(id) }}
      onPin={handlePin}
      onArchive={handleArchive}
      pinConfigured={hasPin()}
      onOpenPinSetup={() => { setPinSetupOpen(true); setPinSetup(''); setPinConfirm(''); setPinSetupError(null) }}
      onOpenPinChange={() => { setPinChangeOpen(true); setPinOld(''); setPinNext(''); setPinNext2(''); setPinChangeError(null) }}
      onLockNow={() => { setLocked(true); setPinInput(''); setPinError(null) }}
      onDelete={handleDelete}
      onMoveNote={(id, folder) => void handleMoveNote(id, folder)}
      onAddFolder={(name) => void handleAddFolder(name)}
      onRenameFolder={(from, to) => void handleRenameFolder(from, to)}
      onDeleteFolder={(name) => void handleDeleteFolder(name)}
      onImport={handleImport}
      onImportText={handleImportText}
      onSaveNote={handleSave}
    />
    {pinSetupOpen && (
      <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Buat PIN'>
        <div className='w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-800'>
          <h2 className='text-lg font-semibold text-stone-900 dark:text-amber-50'>Buat PIN aplikasi</h2>
          <p className='mt-2 text-sm leading-snug text-stone-500 dark:text-stone-400'>PIN minimal 4 digit. PIN disimpan sebagai hash dengan salt lokal. Lupa PIN tidak bisa dipulihkan.</p>
          <label className='mb-1 mt-3 block text-xs font-medium text-stone-500 dark:text-stone-400' htmlFor='pin-baru'>PIN baru</label>
          <input id='pin-baru' type='password' inputMode='numeric' autoFocus value={pinSetup} onChange={(e) => setPinSetup(e.target.value)} className='mb-3 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50' />
          <label className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400' htmlFor='pin-ulang'>Ulangi PIN</label>
          <input id='pin-ulang' type='password' inputMode='numeric' value={pinConfirm} onChange={(e) => setPinConfirm(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveNewPin() }} className='mb-3 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50' />
          {pinSetupError && <p className='mb-3 text-sm text-red-600' role='alert'>{pinSetupError}</p>}
          <div className='flex gap-2'>
            <button onClick={() => setPinSetupOpen(false)} className='flex-1 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'>Batal</button>
            <button onClick={saveNewPin} disabled={!pinSetup} className='flex-1 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50'>Simpan PIN</button>
          </div>
        </div>
      </div>
    )}
    {pinChangeOpen && (
      <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Ganti PIN'>
        <div className='w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-800'>
          <h2 className='text-lg font-semibold text-stone-900 dark:text-amber-50'>Ganti PIN</h2>
          <label className='mb-1 mt-3 block text-xs font-medium text-stone-500 dark:text-stone-400' htmlFor='pin-lama'>PIN lama</label>
          <input id='pin-lama' type='password' inputMode='numeric' autoFocus value={pinOld} onChange={(e) => setPinOld(e.target.value)} className='mb-3 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50' />
          <label className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400' htmlFor='pin-next'>PIN baru</label>
          <input id='pin-next' type='password' inputMode='numeric' value={pinNext} onChange={(e) => setPinNext(e.target.value)} className='mb-3 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50' />
          <label className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400' htmlFor='pin-next2'>Ulangi PIN baru</label>
          <input id='pin-next2' type='password' inputMode='numeric' value={pinNext2} onChange={(e) => setPinNext2(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') changePin() }} className='mb-3 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-800 dark:text-amber-50' />
          {pinChangeError && <p className='mb-3 text-sm text-red-600' role='alert'>{pinChangeError}</p>}
          <div className='flex gap-2'>
            <button onClick={() => setPinChangeOpen(false)} className='flex-1 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'>Batal</button>
            <button onClick={changePin} disabled={!pinOld || !pinNext} className='flex-1 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50'>Ganti PIN</button>
          </div>
        </div>
      </div>
    )}
    {pendingDeleteId && (
      <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Hapus catatan'>
        <div className='w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-800'>
          <h2 className='text-lg font-semibold text-stone-900 dark:text-amber-50'>Hapus catatan ini?</h2>
          <p className='mt-2 text-sm leading-snug text-stone-500 dark:text-stone-400'>Catatan yang dihapus tidak bisa kembali.</p>
          <div className='mt-4 flex gap-2'>
            <button onClick={() => setPendingDeleteId(null)} className='flex-1 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'>Batal</button>
            <button onClick={() => void confirmDeleteNote()} className='flex-1 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-600'>Hapus</button>
          </div>
        </div>
      </div>
    )}
    </>
  )
}
