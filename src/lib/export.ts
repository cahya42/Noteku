import type { Note, Tombstone } from '../types'
import { db } from './db'
import { dateStamp, ownerSlug } from './owner'

export interface NotekuExport {
  app: 'noteku'
  format: 1
  exportedAt: number
  owner: string
  folders: string[]
  tombstones: Tombstone[]
  notes: Note[]
}

export interface ImportPayload {
  notes: Note[]
  folders: string[]
  tombstones: Tombstone[]
  owner: string
  exportedAt: number | null
  legacy: boolean
}

export async function exportJSON(notes: Note[], owner: string, folders: string[]) {
  const tombstones = await db.tombstones.toArray().catch(() => [] as Tombstone[])
  const payload: NotekuExport = {
    app: 'noteku',
    format: 1,
    exportedAt: Date.now(),
    owner: owner.trim(),
    folders: [...new Set(folders.map((f) => f.trim()).filter(Boolean))],
    tombstones,
    notes,
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const tag = payload.owner ? ownerSlug(payload.owner) : 'backup'
  a.download = `noteku-${tag}-${dateStamp(payload.exportedAt)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

function cleanFolders(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map((v) => String(v).trim()).filter(Boolean))]
}

function cleanTombstones(value: unknown): Tombstone[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((t): t is Tombstone => Boolean(t) && typeof (t as Tombstone).id === 'string')
    .map((t) => ({ id: t.id, deletedAt: Number(t.deletedAt) || 0 }))
}

export async function readImportFile(file: File): Promise<ImportPayload> {
  const text = await file.text()
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('File bukan JSON yang valid.')
  }

  // Old backups were a plain array of notes, without an owner label.
  if (Array.isArray(data)) {
    return {
      notes: data as Note[],
      folders: [],
      tombstones: [],
      owner: '',
      exportedAt: null,
      legacy: true,
    }
  }

  const obj = data as Partial<NotekuExport>
  if (obj.app !== 'noteku' || !Array.isArray(obj.notes)) {
    throw new Error('Format tidak valid. Pilih file ekspor Noteku.')
  }
  return {
    notes: obj.notes,
    folders: cleanFolders(obj.folders),
    tombstones: cleanTombstones(obj.tombstones),
    owner: typeof obj.owner === 'string' ? obj.owner.trim() : '',
    exportedAt: typeof obj.exportedAt === 'number' ? obj.exportedAt : null,
    legacy: false,
  }
}

export function noteToMarkdown(note: Note): string {
  let md = `# ${note.title || 'Tanpa judul'}\n\n`
  const text = (note.contentHtml || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '')
  md += text + '\n\n'
  if (note.finance) {
    const entries = Array.isArray(note.finance.entries) && note.finance.entries.length
      ? note.finance.entries
      : [note.finance]
    const lines = entries.filter((e: any) => e.amount > 0 || e.note).map((e: any) => {
      const label = e.type === 'income' ? 'Pemasukan' : 'Pengeluaran'
      let line = `- ${label} — ${e.note || e.category || 'Keuangan'}: Rp${Number(e.amount || 0).toLocaleString('id-ID')}`
      if (e.category && e.note) line += ` (${e.category})`
      if (e.date) line += ` — ${e.date}`
      if (e.merchant) line += ` — ${e.merchant}`
      if (e.dueDate) line += e.paid ? ` — lunas ${e.dueDate}` : ` — jatuh tempo ${e.dueDate}`
      return line
    })
    if (lines.length) md += lines.join('\n') + '\n'
    const income = entries.filter((e: any) => e.type === 'income').reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0)
    const expense = entries.filter((e: any) => e.type !== 'income').reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0)
    if (entries.length > 1) md += `Saldo catatan ini: Rp${(income - expense).toLocaleString('id-ID')}\n`
  }
  const photos = (note.attachments ?? []).length
  if (photos) md += `Bukti bayar terlampir: ${photos} (lihat di Noteku)\n`
  if (note.folder) md += `Folder: ${note.folder}\n`
  if (note.tags.length) md += `Tags: ${note.tags.join(', ')}\n`
  return md
}
