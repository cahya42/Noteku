export type NoteColor =
  | 'default' | 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'pink' | 'gray'

export interface MindMapNodeData {
  label: string
  color?: string
}

export interface MindMapNode {
  id: string
  type?: string
  position: { x: number; y: number }
  data: MindMapNodeData
}

export interface MindMapEdge {
  id: string
  source: string
  target: string
  label?: string
  animated?: boolean
}

export interface MindMap {
  nodes: MindMapNode[]
  edges: MindMapEdge[]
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

export interface Finance {
  type: FinanceType
  /** Nama transaksi, mis. "Beli obat", "Bayar hutang", "Terima gaji". */
  title: string
  amount: number
  category: string
  /** yyyy-mm-dd */
  date: string
  merchant: string
}

export interface Note {
  id: string
  title: string
  content: any // Tiptap JSON
  contentHtml: string
  mindmap: MindMap
  folder: string
  tags: string[]
  color: NoteColor
  pinned: boolean
  attachments: Attachment[]
  finance: Finance | null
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