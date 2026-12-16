import { formatTextToHtml, sanitizeHtml, importedTextToNote } from './importText'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

interface KeepNote {
  title?: string
  textContent?: string
  listContent?: { text?: string; isChecked?: boolean }[]
}

function keepNoteToImported(n: KeepNote): { title: string; html: string } {
  const title = (n.title || '').trim() || 'Catatan Keep'
  let html = ''
  if (typeof n.textContent === 'string' && n.textContent.trim()) {
    html += formatTextToHtml(n.textContent)
  }
  if (Array.isArray(n.listContent) && n.listContent.length) {
    const items = n.listContent
      .map((li) => `<li>${li.isChecked ? '☑ ' : '☐ '}${escapeHtml(li.text || '')}</li>`)
      .join('')
    html += `<ul>${items}</ul>`
  }
  if (!html.trim()) html = '<p></p>'
  return { title, html }
}

function parseKeepJson(text: string): { title: string; html: string }[] | null {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  const arr = Array.isArray(data) ? data : [data]
  if (!arr.length || !arr.every((x) => x && typeof x === 'object')) return null
  const looksKeep = arr.some((x: any) => 'textContent' in x || 'listContent' in x)
  if (!looksKeep) return null
  return arr.map((x) => keepNoteToImported(x as KeepNote))
}

function parseKeepHtml(text: string): { title: string; html: string }[] {
  if (typeof DOMParser === 'undefined') return []
  const doc = new DOMParser().parseFromString(text, 'text/html')
  const notes = Array.from(doc.querySelectorAll('.note, [class*="note"]'))
  if (notes.length) {
    return notes.map((el) => {
      const h = el.querySelector('h1, h2, h3, .title')
      const title = (h?.textContent || '').trim() || 'Catatan Keep'
      const body = el.querySelector('.note-content, .content, [class*="content"]') || el
      // remove title from body clone
      const clone = body.cloneNode(true) as Element
      clone.querySelector('h1,h2,h3,.title')?.remove()
      const html = sanitizeHtml(clone.innerHTML || '')
      return { title, html: html.trim() ? html : '<p></p>' }
    })
  }
  // Fallback: treat whole document as one note
  const titleMatch = text.match(/<title[^>]*>([^<]+)<\/title>/i)
  const title = titleMatch ? titleMatch[1].trim() : 'Catatan Keep'
  const body = doc.body?.innerHTML || text
  const html = sanitizeHtml(body)
  return [{ title, html: html.trim() ? html : '<p></p>' }]
}

export function parseKeepFile(text: string, filename = ''): { title: string; html: string }[] {
  const json = parseKeepJson(text)
  if (json) return json
  if (/<html/i.test(text) || /<body/i.test(text) || /<h[12]/i.test(text)) {
    const parsed = parseKeepHtml(text)
    if (parsed.length) return parsed
  }
  // Fallback to generic text import
  const one = importedTextToNote(text, filename)
  return [one]
}
