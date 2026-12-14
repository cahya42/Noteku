import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Placeholder from '@tiptap/extension-placeholder'
import Image from '@tiptap/extension-image'
import {
  Bold, Italic, Underline as UIcon, Strikethrough, List, ListOrdered, CheckSquare,
  Quote, Code, Heading1, Heading2, Heading3, Undo, Redo, Image as ImageIcon, Mic, MicOff,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { fileToDataUrl } from '../lib/image'

interface Props {
  content: any
  onChange: (json: any, html: string) => void
}

export function RichTextEditor({ content, onChange }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [imgBusy, setImgBusy] = useState(false)
  const [imgError, setImgError] = useState<string | null>(null)
  const [listening, setListening] = useState(false)
  const [speechError, setSpeechError] = useState<string | null>(null)
  const recognitionRef = useRef<any>(null)
  const editor = useEditor({
    extensions: [
      StarterKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: 'Mulai menulis...' }),
      Image.configure({ allowBase64: true }),
    ],
    content: content || { type: 'doc', content: [{ type: 'paragraph' }] },
    onUpdate: ({ editor }) => {
      onChange(editor.getJSON(), editor.getHTML())
    },
  })

  useEffect(() => {
    if (editor && content && !editor.isFocused) {
      try {
        const current = editor.getJSON()
        if (JSON.stringify(current) !== JSON.stringify(content)) {
          editor.commands.setContent(content, { emitUpdate: false })
        }
      } catch {
        // ignore
      }
    }
  }, [editor, content])

  if (!editor) return null

  const stopListening = () => {
    try { recognitionRef.current?.stop() } catch { /* sudah berhenti */ }
  }

  const toggleListening = () => {
    if (listening) {
      stopListening()
      return
    }
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!Ctor) {
      setSpeechError('Suara jadi teks tidak didukung browser ini. Coba Chrome/Edge, atau ketik manual.')
      return
    }
    setSpeechError(null)
    try {
      const rec = new Ctor()
      rec.lang = 'id-ID'
      rec.continuous = true
      rec.interimResults = true
      rec.onresult = (event: any) => {
        let text = ''
        for (let i = event.resultIndex; i < event.results.length; i++) {
          text += event.results[i][0]?.transcript ?? ''
        }
        text = text.trim()
        if (!text) return
        editor.chain().focus().insertContent(text + ' ').run()
        onChange(editor.getJSON(), editor.getHTML())
      }
      rec.onerror = (event: any) => {
        setListening(false)
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setSpeechError('Izin mikrofon ditolak. Izinkan akses mikrofon untuk browser ini.')
        } else if (event.error === 'audio-capture') {
          setSpeechError('Mikrofon tidak ditemukan.')
        } else if (event.error !== 'aborted') {
          setSpeechError('Pengenalan suara berhenti: ' + String(event.error || 'tidak diketahui'))
        }
      }
      rec.onend = () => setListening(false)
      recognitionRef.current = rec
      rec.start()
      setListening(true)
    } catch {
      setSpeechError('Tidak dapat memulai suara jadi teks.')
    }
  }

  const insertImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setImgError('Pilih file gambar.')
      return
    }
    setImgBusy(true)
    setImgError(null)
    try {
      const dataUrl = await fileToDataUrl(file)
      editor.chain().focus().setImage({ src: dataUrl, alt: file.name || 'gambar' }).run()
      onChange(editor.getJSON(), editor.getHTML())
    } catch (e) {
      setImgError(e instanceof Error ? e.message : 'Gagal menyisipkan gambar.')
    } finally {
      setImgBusy(false)
    }
  }

  const btn = (active: boolean) =>
    `p-2 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 ${active ? 'bg-slate-200 dark:bg-slate-700 text-indigo-500' : ''}`

  return (
    <div className="flex flex-col h-full">
      <div className="flex flex-wrap gap-1 p-2 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
        <button className={btn(editor.isActive('heading', { level: 1 }))} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} title="H1"><Heading1 className="w-4 h-4" /></button>
        <button className={btn(editor.isActive('heading', { level: 2 }))} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} title="H2"><Heading2 className="w-4 h-4" /></button>
        <button className={btn(editor.isActive('heading', { level: 3 }))} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} title="H3"><Heading3 className="w-4 h-4" /></button>
        <span className="w-px bg-slate-300 dark:bg-slate-600 mx-1" />
        <button className={btn(editor.isActive('bold'))} onClick={() => editor.chain().focus().toggleBold().run()} title="Bold"><Bold className="w-4 h-4" /></button>
        <button className={btn(editor.isActive('italic'))} onClick={() => editor.chain().focus().toggleItalic().run()} title="Italic"><Italic className="w-4 h-4" /></button>
        <button className={btn(editor.isActive('underline'))} onClick={() => editor.chain().focus().toggleUnderline().run()} title="Underline"><UIcon className="w-4 h-4" /></button>
        <button className={btn(editor.isActive('strike'))} onClick={() => editor.chain().focus().toggleStrike().run()} title="Strike"><Strikethrough className="w-4 h-4" /></button>
        <span className="w-px bg-slate-300 dark:bg-slate-600 mx-1" />
        <button className={btn(editor.isActive('bulletList'))} onClick={() => editor.chain().focus().toggleBulletList().run()} title="Bullet"><List className="w-4 h-4" /></button>
        <button className={btn(editor.isActive('orderedList'))} onClick={() => editor.chain().focus().toggleOrderedList().run()} title="Numbered"><ListOrdered className="w-4 h-4" /></button>
        <button className={btn(editor.isActive('taskList'))} onClick={() => editor.chain().focus().toggleTaskList().run()} title="Checklist"><CheckSquare className="w-4 h-4" /></button>
        <span className="w-px bg-slate-300 dark:bg-slate-600 mx-1" />
        <button className={btn(editor.isActive('image'))} onClick={() => fileRef.current?.click()} disabled={imgBusy} title="Sisipkan gambar" aria-label="Sisipkan gambar"><ImageIcon className="w-4 h-4" /></button>
        <button className={btn(listening)} onClick={toggleListening} title={listening ? 'Berhenti mendengarkan' : 'Suara jadi teks'} aria-label="Suara jadi teks" aria-pressed={listening}>{listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}</button>
        <button className={btn(editor.isActive('blockquote'))} onClick={() => editor.chain().focus().toggleBlockquote().run()} title="Quote"><Quote className="w-4 h-4" /></button>
        <button className={btn(editor.isActive('codeBlock'))} onClick={() => editor.chain().focus().toggleCodeBlock().run()} title="Code"><Code className="w-4 h-4" /></button>
        <span className="w-px bg-slate-300 dark:bg-slate-600 mx-1" />
        <button className={btn(false)} onClick={() => editor.chain().focus().undo().run()} title="Undo"><Undo className="w-4 h-4" /></button>
        <button className={btn(false)} onClick={() => editor.chain().focus().redo().run()} title="Redo"><Redo className="w-4 h-4" /></button>
      </div>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void insertImageFile(f) }} />
      {imgBusy && <p className="px-4 py-1 text-xs text-stone-500" role="status">Memproses gambar…</p>}
      {listening && <p className="px-4 py-1 text-xs text-indigo-600" role="status">Mendengarkan… silakan bicara. Klik mikrofon lagi untuk berhenti.</p>}
      {speechError && <p className="px-4 py-1 text-xs text-red-600" role="alert">{speechError}</p>}
      {imgError && <p className="px-4 py-1 text-xs text-red-600" role="alert">{imgError}</p>}
      <div className="flex-1 overflow-auto p-4 prose dark:prose-invert max-w-none [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-xl">
        <EditorContent editor={editor} className="min-h-full outline-none" />
      </div>
    </div>
  )
}