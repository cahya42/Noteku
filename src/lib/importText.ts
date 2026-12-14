function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function inlineMd(escaped: string): string {
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
}

function isHr(line: string): boolean {
  return /^\s*([-*_])(\s*\1\s*){2,}$/.test(line)
}

function formatBlock(block: string): string {
  const lines = block.split('\n').map((l) => l.trimEnd())
  const first = lines[0]?.trim() ?? ''
  if (lines.length === 1 && isHr(first)) return '<hr>'
  const heading = first.match(/^(#{1,6})\s+(.+)$/)
  if (lines.length === 1 && heading) {
    return `<h${heading[1].length}>${inlineMd(escapeHtml(heading[2].trim()))}</h${heading[1].length}>`
  }
  if (lines.every((l) => /^\s*[-*•]\s+/.test(l) && l.trim())) {
    const items = lines.map((l) => `<li>${inlineMd(escapeHtml(l.replace(/^\s*[-*•]\s+/, '').trim()))}</li>`).join('')
    return `<ul>${items}</ul>`
  }
  if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l) && l.trim())) {
    const items = lines.map((l) => `<li>${inlineMd(escapeHtml(l.replace(/^\s*\d+[.)]\s+/, '').trim()))}</li>`).join('')
    return `<ol>${items}</ol>`
  }
  if (lines.every((l) => l.trim().startsWith('>'))) {
    const text = lines.map((l) => l.trim().replace(/^>\s?/, '')).join('<br>')
    return `<blockquote><p>${inlineMd(escapeHtml(text))}</p></blockquote>`
  }
  // Pipe rows stay as readable text without a table.
  return `<p>${lines.map((l) => inlineMd(escapeHtml(l.trim()))).join('<br>')}</p>`
}

export function formatTextToHtml(text: string): string {
  const clean = text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim()
  if (!clean) return ''
  return clean.split(/\n{2,}/).map(formatBlock).join('')
}

const ALLOWED_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'STRONG', 'B', 'EM', 'I', 'CODE', 'PRE', 'A', 'BR', 'HR'])

function htmlNodeToHtml(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent ?? '')
  if (node.nodeType !== Node.ELEMENT_NODE) return ''
  const el = node as Element
  const tag = el.tagName
  if (tag === 'SCRIPT' || tag === 'STYLE') return ''
  const inner = Array.from(el.childNodes).map(htmlNodeToHtml).join('')
  if (!ALLOWED_TAGS.has(tag)) return inner
  if (tag === 'BR') return '<br>'
  if (tag === 'HR') return '<hr>'
  if (tag === 'A') {
    const href = el.getAttribute('href') ?? ''
    if (/^https?:\/\//i.test(href)) return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
    return inner
  }
  return `<${tag.toLowerCase()}>${inner}</${tag.toLowerCase()}>`
}

export function sanitizeHtml(html: string): string {
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, (m) => {
      const name = m.match(/^<\/?([a-z0-9]+)/i)?.[1]?.toUpperCase() ?? ''
      return ALLOWED_TAGS.has(name) ? m : ''
    })
  }
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const body = doc.body
  return Array.from(body.childNodes).map(htmlNodeToHtml).join('')
}

export interface ImportedNote { title: string; html: string }

export function importedTextToNote(raw: string, filename = ''): ImportedNote {
  const text = raw.replace(/\r\n?/g, '\n').trim()
  const nameFromFile = filename.replace(/\.(txt|md|markdown|html?|htm)$/i, '').trim()
  const looksHtml = /\.(html?|htm)$/i.test(filename) || /^\s*(<!doctype\s+html|<html[\s>]|<body[\s>])/i.test(text) || (text.includes('<p>') && text.includes('</p>') && !text.includes('# '))
  if (looksHtml) {
    const titleMatch = text.match(/<title[^>]*>([^<]+)<\/title>/i)
    const h1Match = text.match(/<h1[^>]*>([^<]+)<\/h1>/i)
    const strip = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    return {
      title: (h1Match ? strip(h1Match[1]) : titleMatch ? strip(titleMatch[1]) : nameFromFile) || 'Catatan impor',
      html: sanitizeHtml(text),
    }
  }
  const lines = text.split('\n')
  let title = nameFromFile
  let body = text
  if (!title) {
    // First short line followed by a blank line reads as a title.
    const first = lines[0]?.trim() ?? ''
    if (first && first.length <= 90 && (lines[1]?.trim() === '' || lines.length === 1)) {
      title = first.replace(/^#{1,6}\s+/, '')
      body = lines.slice(1).join('\n').trim()
    }
  } else if (lines[0]?.trim() && lines[0].trim().length <= 90 && lines[1]?.trim() === '') {
    // Keep the first line in the body as a heading for a nicer read,
    // unless it repeats the file name.
    if (lines[0].trim().toLowerCase() !== title.toLowerCase()) {
      body = `## ${lines[0].trim()}\n\n${lines.slice(2).join('\n')}`
      if (lines.slice(2).join('\n').trim() === '') body = text
    }
  }
  return { title: title || 'Catatan impor', html: formatTextToHtml(body) }
}
