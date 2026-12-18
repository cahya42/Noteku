import { useEffect, useMemo, useState, useCallback, lazy, Suspense } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useNotes } from './hooks/useNotes'
import { useFolders } from './hooks/useFolders'
import { Dashboard } from './components/Dashboard'
import { AudioNoteView } from './components/AudioNoteView'
import { useUIStore } from './store/useStore'
import type { Attachment, Note, NoteColor } from './types'
import { db, deleteFolder, newId, renameFolder, saveFolder, saveNote } from './lib/db'
import { getOwner, setOwner as saveOwner } from './lib/owner'
import type { ImportPayload } from './lib/export'
import { plainTextToHtml } from './lib/text'
import { getPinSalt, hasPin, setPin, verifyPin } from './lib/pin'
import { markDoneOn } from './lib/agenda'
import { registerAlarmActionHandler } from './lib/reminders'
import { mergePayload } from './lib/merge'
import { useGoogleSync } from './hooks/useGoogleSync'

const NoteEditor = lazy(() =>
  import('./components/NoteEditor').then((m) => ({ default: m.NoteEditor }))
)

export default function App() {
  const { notes, refresh, createNote, updateNote, removeNote } = useNotes()
  const { folders: storedFolders, addFolder, refresh: refreshFolders } = useFolders()
  const [openId, setOpenId] = useState<string | null>(null)
  const [openEditing, setOpenEditing] = useState(false)
  const [draftNote, setDraftNote] = useState<Note | null>(null)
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

  // Tangkap konten yang dibagikan dari aplikasi lain (PWA share target).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('share') !== '1') return
    const title = params.get('title') || ''
    const text = params.get('text') || ''
    const url = params.get('url') || ''
    const body = [text, url].filter(Boolean).join('\n\n')
    if (!title && !body) return
    void (async () => {
      await createNote({ title: title || 'Dibagikan', contentHtml: plainTextToHtml(body), content: plainTextToHtml(body) })
      // Bersihkan param agar tidak membuat catatan ulang saat muat ulang.
      const clean = new URL(window.location.href)
      clean.search = ''
      window.history.replaceState({}, '', clean.toString())
    })()
  }, [createNote])

  // Tombol back Android: kembali ke beranda, bukan menutup aplikasi.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let handle: { remove: () => Promise<void> } | null = null
    let cancelled = false
    void CapacitorApp.addListener('backButton', () => {
      if (locked) {
        void CapacitorApp.exitApp()
        return
      }
      if (pinSetupOpen) { setPinSetupOpen(false); return }
      if (pinChangeOpen) { setPinChangeOpen(false); return }
      if (pendingDeleteId) { setPendingDeleteId(null); return }
      if (openId) { setDraftNote(null); setOpenId(null); return }
      window.dispatchEvent(new CustomEvent('noteku:back'))
    })
      .then((h) => {
        if (cancelled) void h.remove()
        else handle = h
      })
      .catch(() => {})
    return () => {
      cancelled = true
      if (handle) void handle.remove()
    }
  }, [locked, openId, pinSetupOpen, pinChangeOpen, pendingDeleteId])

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

  const openNote = notes.find((n) => n.id === openId) ?? (draftNote && draftNote.id === openId ? draftNote : null)

  const isAudioOnlyNote = (n: Note) => {
    const hasAudio = (n.attachments ?? []).some((a) => a.kind === 'audio')
    if (!hasAudio) return false
    const html = n.contentHtml || ''
    const hasDoc = html.replace(/<[^>]*>/g, ' ').trim().length > 0 || /<img/i.test(html)
    return !hasDoc && !(n.agenda?.length) && !n.finance
  }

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

  const handleCreate = () => {
    const now = Date.now()
    // Draft belum disimpan ke beranda sampai pengguna mengetik atau menulis.
    const draft: Note = {
      id: newId(),
      title: '',
      content: { type: 'doc', content: [{ type: 'paragraph' }] },
      contentHtml: '',
      agenda: [],
      folder: '',
      tags: [],
      color: 'default',
      pinned: false,
      attachments: [],
      finance: null,
      archived: false,
      createdAt: now,
      updatedAt: now,
    }
    setDraftNote(draft)
    setOpenEditing(true)
    setOpenId(draft.id)
  }

  const handleCreateAudioNote = async (attachment: Attachment) => {
    const now = new Date()
    const tanggal = now.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' })
    const jam = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    await createNote({ title: `Rekaman ${tanggal} ${jam}`, attachments: [attachment] })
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
    if (openId === id) { setDraftNote(null); setOpenId(null) }
  }

  const handleSave = async (note: Note) => {
    await rememberFolder(note.folder)
    const existing = await db.notes.get(note.id)
    if (existing) {
      await updateNote(note.id, note)
    } else {
      await saveNote(note)
      setDraftNote(null)
      await refresh()
    }
  }

  const mergeFromSync = useCallback(async (payload: ImportPayload) => {
    await mergePayload(payload)
    await refreshFolders()
    await refresh()
  }, [refresh, refreshFolders])

  const googleSync = useGoogleSync({ notes, folders, owner, onMerge: mergeFromSync })

  // Merge a JSON file into local data. The newest updatedAt wins, so a file
  // from another device fills gaps without overwriting newer local edits.
  const handleImport = async (payload: ImportPayload): Promise<string> => {
    const { changed, skipped, deleted } = await mergePayload(payload)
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
    const isAudio = isAudioOnlyNote(openNote)
    const deleteDialog = pendingDeleteId && (
      <div className='fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4' role='dialog' aria-modal='true' aria-label='Hapus catatan'>
        <div className='w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-800'>
          <h2 className='text-lg font-semibold text-stone-900 dark:text-amber-50'>Hapus {isAudio ? 'rekaman' : 'catatan'} ini?</h2>
          <p className='mt-2 text-sm leading-snug text-stone-500 dark:text-stone-400'>
            {isAudio ? 'Rekaman dan file audionya akan dihapus dari perangkat. Tidak bisa kembali.' : 'Catatan yang dihapus tidak bisa kembali.'}
          </p>
          <div className='mt-4 flex gap-2'>
            <button onClick={() => setPendingDeleteId(null)} className='flex-1 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-amber-100 dark:hover:bg-stone-800'>Batal</button>
            <button onClick={() => void confirmDeleteNote()} className='flex-1 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-600'>Hapus</button>
          </div>
        </div>
      </div>
    )
    if (isAudio) {
      return (
        <>
          <AudioNoteView note={openNote} onBack={() => { setDraftNote(null); setOpenId(null) }} onDelete={handleDelete} />
          {deleteDialog}
        </>
      )
    }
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
          onBack={() => { setDraftNote(null); setOpenId(null) }}
          onSave={handleSave}
          startEditing={openEditing}
        />
      </Suspense>
      {deleteDialog}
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
      onCreateAudioNote={handleCreateAudioNote}
      onQuickCreate={handleQuickCreate}
      onOpen={(id) => { setDraftNote(null); setOpenEditing(false); setOpenId(id) }}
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
      google={googleSync}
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
          <h2 className='text-lg font-semibold text-stone-900 dark:text-amber-50'>Hapus {notes.find((n) => n.id === pendingDeleteId && isAudioOnlyNote(n)) ? 'rekaman' : 'catatan'} ini?</h2>
          <p className='mt-2 text-sm leading-snug text-stone-500 dark:text-stone-400'>
            {notes.find((n) => n.id === pendingDeleteId && isAudioOnlyNote(n)) ? 'Rekaman dan file audionya akan dihapus dari perangkat. Tidak bisa kembali.' : 'Catatan yang dihapus tidak bisa kembali.'}
          </p>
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
