import Dexie from 'dexie'
import type { Table } from 'dexie'
import type { Note, Tombstone, FolderRecord } from '../types'

export class NotesDB extends Dexie {
  notes!: Table<Note, string>
  tombstones!: Table<Tombstone, string>
  folders!: Table<FolderRecord, string>

  constructor() {
    super('noteku-db')
    this.version(1).stores({
      notes: 'id, title, pinned, updatedAt, *tags',
    })
    this.version(2).stores({
      notes: 'id, title, pinned, updatedAt, *tags',
      tombstones: 'id, deletedAt',
    })
    this.version(3).stores({
      notes: 'id, title, pinned, updatedAt, folder, *tags',
      tombstones: 'id, deletedAt',
    }).upgrade(async (tx) => {
      await tx.table('notes').toCollection().modify((note: Note) => {
        if (typeof note.folder !== 'string') note.folder = ''
      })
    })
    this.version(4).stores({
      notes: 'id, title, pinned, updatedAt, folder, *tags',
      tombstones: 'id, deletedAt',
      folders: 'name, createdAt',
    }).upgrade(async (tx) => {
      // Folders made only from notes stay available after the notes are moved or deleted.
      const names = new Set<string>()
      await tx.table('notes').toCollection().each((note: Note) => {
        const name = (note.folder ?? '').trim()
        if (name) names.add(name)
      })
      for (const name of names) {
        await tx.table('folders').put({ name, createdAt: Date.now() })
      }
    })
    this.version(5).stores({
      notes: 'id, title, pinned, updatedAt, folder, *tags',
      tombstones: 'id, deletedAt',
      folders: 'name, createdAt',
    }).upgrade(async (tx) => {
      await tx.table('notes').toCollection().modify((note: Note) => {
        if (!Array.isArray(note.attachments)) note.attachments = []
        if (!note.finance) note.finance = null
      })
    })
    this.version(6).stores({
      notes: 'id, title, pinned, updatedAt, folder, *tags',
      tombstones: 'id, deletedAt',
      folders: 'name, createdAt',
    }).upgrade(async (tx) => {
      await tx.table('notes').toCollection().modify((note: Note) => {
        if (note.finance && typeof note.finance.title !== 'string') note.finance.title = ''
      })
    })
    this.version(7).stores({
      notes: 'id, title, pinned, updatedAt, folder, archived, *tags',
      tombstones: 'id, deletedAt',
      folders: 'name, createdAt',
    }).upgrade(async (tx) => {
      await tx.table('notes').toCollection().modify((note: Note) => {
        const f = note.finance as any
        if (f && !Array.isArray(f.entries)) {
          f.entries = [{
            id: crypto.randomUUID(),
            note: typeof f.title === 'string' && f.title !== 'Keuangan' ? f.title : '',
            type: f.type === 'income' ? 'income' : 'expense',
            amount: Number(f.amount) || 0,
            category: f.category ?? '',
            date: f.date ?? '',
            merchant: f.merchant ?? '',
            ...(f.dueDate ? { dueDate: f.dueDate } : {}),
            ...(f.paid !== undefined ? { paid: f.paid } : {}),
          }]
        }
        if (typeof (note as any).archived !== 'boolean') (note as any).archived = false
      })
    })
    this.version(8).stores({
      notes: 'id, title, pinned, updatedAt, folder, archived, *tags',
      tombstones: 'id, deletedAt',
      folders: 'name, createdAt',
    }).upgrade(async (tx) => {
      await tx.table('notes').toCollection().modify((note: Note) => {
        if (!Array.isArray((note as any).agenda)) (note as any).agenda = []
      })
    })
  }
}

export const db = new NotesDB()

export async function getAllNotes(): Promise<Note[]> {
  return db.notes.orderBy('updatedAt').reverse().toArray()
}

export async function getNote(id: string): Promise<Note | undefined> {
  return db.notes.get(id)
}

export async function saveNote(note: Note): Promise<void> {
  await db.transaction('rw', db.notes, db.tombstones, async () => {
    await db.notes.put(note)
    await db.tombstones.delete(note.id)
  })
}

export async function deleteNote(id: string): Promise<void> {
  await db.transaction('rw', db.notes, db.tombstones, async () => {
    await db.notes.delete(id)
    await db.tombstones.put({ id, deletedAt: Date.now() })
  })
}

export async function clearAllNotes(): Promise<void> {
  await db.transaction('rw', db.notes, db.tombstones, async () => {
    await db.notes.clear()
    await db.tombstones.clear()
  })
}

export async function getAllFolders(): Promise<string[]> {
  const rows = await db.folders.orderBy('name').toArray()
  return rows.map((row) => row.name)
}

export async function saveFolder(name: string): Promise<void> {
  const clean = name.trim()
  if (!clean) return
  const existing = await db.folders.get(clean)
  await db.folders.put({ name: clean, createdAt: existing?.createdAt ?? Date.now() })
}

// Rename a folder and move every note in it to the new name.
export async function renameFolder(from: string, to: string): Promise<Note[]> {
  const oldName = from.trim()
  const newName = to.trim()
  if (!oldName || !newName || oldName === newName) return []
  const changed: Note[] = []
  await db.transaction('rw', db.notes, db.tombstones, db.folders, async () => {
    const row = await db.folders.get(oldName)
    await db.folders.delete(oldName)
    await db.folders.put({ name: newName, createdAt: row?.createdAt ?? Date.now() })
    const notes = await db.notes.where('folder').equals(oldName).toArray()
    const now = Date.now()
    for (const note of notes) {
      const updated: Note = { ...note, folder: newName, updatedAt: now }
      await db.notes.put(updated)
      await db.tombstones.delete(updated.id)
      changed.push(updated)
    }
  })
  return changed
}

// Delete a folder. The notes stay and become folderless.
export async function deleteFolder(name: string): Promise<Note[]> {
  const clean = name.trim()
  if (!clean) return []
  const changed: Note[] = []
  await db.transaction('rw', db.notes, db.tombstones, db.folders, async () => {
    await db.folders.delete(clean)
    const notes = await db.notes.where('folder').equals(clean).toArray()
    const now = Date.now()
    for (const note of notes) {
      const updated: Note = { ...note, folder: '', updatedAt: now }
      await db.notes.put(updated)
      await db.tombstones.delete(updated.id)
      changed.push(updated)
    }
  })
  return changed
}

export function newId(): string {
  return crypto.randomUUID()
}
