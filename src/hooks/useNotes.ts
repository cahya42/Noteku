import { useEffect, useState, useCallback } from 'react'
import { db, getAllNotes, saveNote, deleteNote } from '../lib/db'
import type { Note, NoteInput } from '../types'
import { newId } from '../lib/db'

export function useNotes() {
  const [notes, setNotes] = useState<Note[]>([])
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    const all = await getAllNotes()
    setNotes(all)
    setLoading(false)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const createNote = useCallback(async (partial?: Partial<NoteInput>): Promise<Note> => {
    const now = Date.now()
    const note: Note = {
      id: newId(),
      title: partial?.title ?? '',
      content: partial?.content ?? { type: 'doc', content: [{ type: 'paragraph' }] },
      contentHtml: partial?.contentHtml ?? '',
      agenda: partial?.agenda ?? [],
      folder: partial?.folder ?? '',
      tags: partial?.tags ?? [],
      color: partial?.color ?? 'default',
      pinned: partial?.pinned ?? false,
      paragraphSpacing: partial?.paragraphSpacing ?? 1,
      attachments: partial?.attachments ?? [],
      finance: partial?.finance ?? null,
      archived: partial?.archived ?? false,
      createdAt: now,
      updatedAt: now,
    }
    await saveNote(note)
    await refresh()
    return note
  }, [refresh])

  const updateNote = useCallback(async (id: string, patch: Partial<Note>) => {
    const existing = await db.notes.get(id)
    if (!existing) return
    const updated: Note = { ...existing, ...patch, updatedAt: Date.now() }
    await saveNote(updated)
    await refresh()
    return updated
  }, [refresh])

  const removeNote = useCallback(async (id: string) => {
    await deleteNote(id)
    await refresh()
  }, [refresh])

  const archiveNote = useCallback(async (id: string, archived: boolean) => {
    await updateNote(id, { archived })
  }, [updateNote])

  return { notes, loading, refresh, createNote, updateNote, removeNote, archiveNote }
}
