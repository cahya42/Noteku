export interface NoteTemplate {
  id: string
  name: string
  title: string
  contentHtml: string
  folder: string
  tags: string[]
  createdAt: number
}

const KEY = 'noteku-templates'

export function loadTemplates(): NoteTemplate[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr)) return []
    return arr.filter((t) => t && typeof t.id === 'string')
  } catch {
    return []
  }
}

export function saveTemplates(list: NoteTemplate[]): void {
  localStorage.setItem(KEY, JSON.stringify(list))
}

export function addTemplate(t: Omit<NoteTemplate, 'id' | 'createdAt'>): NoteTemplate {
  const item: NoteTemplate = { ...t, id: `tpl-${Date.now()}`, createdAt: Date.now() }
  const list = loadTemplates()
  list.unshift(item)
  saveTemplates(list)
  return item
}

export function removeTemplate(id: string): void {
  saveTemplates(loadTemplates().filter((t) => t.id !== id))
}
