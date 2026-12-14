import type { ReactNode } from 'react'

export function highlightText(text: string, query: string): ReactNode {
  const q = query.trim().toLowerCase()
  if (!q || !text) return text
  const lower = text.toLowerCase()
  const parts: ReactNode[] = []
  let from = 0
  let index = lower.indexOf(q, from)
  let key = 0
  while (index !== -1) {
    if (index > from) parts.push(text.slice(from, index))
    const end = index + q.length
    parts.push(
      <mark key={key++} className='rounded bg-yellow-300 px-0.5 text-stone-900 dark:bg-yellow-600 dark:text-white'>
        {text.slice(index, end)}
      </mark>,
    )
    from = end
    index = lower.indexOf(q, from)
  }
  if (from < text.length) parts.push(text.slice(from))
  return parts.length ? parts : text
}
