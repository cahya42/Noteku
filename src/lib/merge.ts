import type { Note } from '../types'
import type { ImportPayload } from './export'
import { db, saveFolder } from './db'
import { clampParagraphSpacing } from './spacing'

export function safeNote(raw: Note): Note {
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
    paragraphSpacing: clampParagraphSpacing(raw.paragraphSpacing),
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

export interface MergeResult {
  changed: number
  skipped: number
  deleted: number
}

// Merge a payload into local data. The newest updatedAt wins, so data from
// another device fills gaps without overwriting newer local edits.
export async function mergePayload(payload: ImportPayload): Promise<MergeResult> {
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
  return { changed, skipped, deleted }
}
