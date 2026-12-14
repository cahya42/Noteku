import { useEffect, useState, useMemo } from 'react'
import { X, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Note } from '../types'

interface Slide {
  title: string
  html: string
}

function buildSlides(note: Note): Slide[] {
  const slides: Slide[] = []
  // Title slide
  slides.push({ title: note.title || 'Tanpa judul', html: '' })

  const doc = new DOMParser().parseFromString(note.contentHtml || '', 'text/html')
  const body = doc.body
  let current: Slide | null = null
  Array.from(body.children).forEach((el) => {
    const tag = el.tagName.toLowerCase()
    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      if (current) slides.push(current)
      current = { title: el.textContent || '', html: '' }
    } else {
      if (!current) current = { title: note.title || 'Catatan', html: '' }
      current.html += el.outerHTML
    }
  })
  if (current) slides.push(current)

  // Mind map slide
  if (note.mindmap.nodes.length > 0) {
    const items = note.mindmap.nodes.map((n) => `<li>${escapeHtml(n.data.label)}</li>`).join('')
    slides.push({ title: 'Peta Alur Pemikiran', html: `<ul>${items}</ul>` })
  }

  if (slides.length === 1) {
    slides.push({ title: 'Isi Catatan', html: note.contentHtml || '' })
  }
  return slides
}

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

interface Props {
  note: Note
  onClose: () => void
}

export function PresentationMode({ note, onClose }: Props) {
  const slides = useMemo(() => buildSlides(note), [note])
  const [idx, setIdx] = useState(0)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight' || e.key === ' ') setIdx((i) => Math.min(slides.length - 1, i + 1))
      if (e.key === 'ArrowLeft') setIdx((i) => Math.max(0, i - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slides.length, onClose])

  const slide = slides[idx]

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col">
      <div className="flex items-center justify-between p-4">
        <span className="text-sm text-slate-400">{idx + 1} / {slides.length}</span>
        <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-800"><X className="w-5 h-5" /></button>
      </div>
      <div className="flex-1 flex items-center justify-center px-8 py-4">
        <div className="max-w-4xl w-full">
          <h1 className="text-4xl md:text-6xl font-bold mb-6">{slide.title}</h1>
          <div className="text-xl md:text-2xl leading-relaxed prose prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: slide.html }} />
        </div>
      </div>
      <div className="flex items-center justify-center gap-4 p-4">
        <button onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0} className="p-3 rounded-full bg-slate-800 disabled:opacity-40">
          <ChevronLeft className="w-6 h-6" />
        </button>
        <button onClick={() => setIdx((i) => Math.min(slides.length - 1, i + 1))} disabled={idx === slides.length - 1} className="p-3 rounded-full bg-slate-800 disabled:opacity-40">
          <ChevronRight className="w-6 h-6" />
        </button>
      </div>
    </div>
  )
}