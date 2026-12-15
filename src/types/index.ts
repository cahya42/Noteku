export type NoteColor =
  | 'default' | 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'pink' | 'gray'

export type AgendaKind = 'task' | 'event'

export type AgendaRepeat = 'daily' | 'weekly' | 'monthly'

export interface AgendaItem {
  id: string
  text: string
  kind: AgendaKind
  /** yyyy-mm-dd */
  date: string
  /** HH:mm, opsional */
  time?: string
  /** Menit sebelum waktu acara untuk alarm. Tanpa nilai = tanpa alarm. */
  alarmMinutes?: number
  /** Pengulangan agenda/alarm. Tanpa nilai = sekali saja. */
  repeat?: AgendaRepeat
  done?: boolean
  /** Tanggal (yyyy-mm-dd) kemunculan yang sudah selesai untuk agenda berulang. */
  doneDates?: string[]
}

export type AttachmentKind = 'photo' | 'receipt' | 'payment' | 'other'

export interface Attachment {
  id: string
  name: string
  kind: AttachmentKind
  /** Compressed data URL (image/jpeg). Kept in IndexedDB with the note. */
  dataUrl: string
  mime: string
  size: number
  createdAt: number
}

export type FinanceType = 'expense' | 'income'

export interface FinanceEntry {
  id: string
  /** Keterangan transaksi, mis. "Beli obat" atau "Terima gaji". */
  note: string
  type: FinanceType
  amount: number
  category: string
  /** yyyy-mm-dd */
  date: string
  merchant: string
  /** yyyy-mm-dd, opsional untuk hutang/tagihan. */
  dueDate?: string
  paid?: boolean
  attachmentId?: string
}

export interface Finance {
  type: FinanceType
  /** Nama transaksi, mis. "Beli obat", "Bayar hutang", "Terima gaji". */
  title: string
  amount: number
  category: string
  /** yyyy-mm-dd */
  date: string
  merchant: string
  /** Jatuh tempo baris lama tunggal, opsional. */
  dueDate?: string
  paid?: boolean
  /** Banyak baris transaksi dalam satu catatan \"Keuangan\". */
  entries?: FinanceEntry[]
}

export interface Note {
  id: string
  title: string
  content: any // Tiptap JSON
  contentHtml: string
  agenda: AgendaItem[]
  folder: string
  tags: string[]
  color: NoteColor
  pinned: boolean
  attachments: Attachment[]
  finance: Finance | null
  archived?: boolean
  createdAt: number
  updatedAt: number
}

export type NoteInput = Omit<Note, 'id' | 'createdAt' | 'updatedAt'>

export interface Tombstone {
  id: string
  deletedAt: number
}

export interface FolderRecord {
  name: string
  createdAt: number
}