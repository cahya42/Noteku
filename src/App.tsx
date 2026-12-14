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

const NoteEditor = lazy(() =>
  import('./components/NoteEditor').then((m) => ({ default: m.NoteEditor }))
)

function safeNote(raw: Note): Note {
  return {
    id: raw.id || crypto.randomUUID(),
    title: raw.title ?? '',
    content: raw.content ?? { type: 'doc', content: [{ type: 'paragraph' }] },
    contentHtml: raw.contentHtml ?? '',
    mindmap: raw.mindmap ?? { nodes: [], edges: [] },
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
        }
      : null,
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  }
}

export default function App() {
  const { notes, refresh, createNote, updateNote, removeNote } = useNotes()
  const { folders: storedFolders, addFolder, refresh: refreshFolders } = useFolders()
  const [openId, setOpenId] = useState<string | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [owner, setOwnerState] = useState<string>(() => getOwner())
  const dark = useUIStore((s) => s.dark)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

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
      onOpen={setOpenId}
      onPin={handlePin}
      onDelete={handleDelete}
      onMoveNote={(id, folder) => void handleMoveNote(id, folder)}
      onAddFolder={(name) => void handleAddFolder(name)}
      onRenameFolder={(from, to) => void handleRenameFolder(from, to)}
      onDeleteFolder={(name) => void handleDeleteFolder(name)}
      onImport={handleImport}
      onImportText={handleImportText}
    />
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
