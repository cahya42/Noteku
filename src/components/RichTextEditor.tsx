import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Placeholder from '@tiptap/extension-placeholder'
import Image from '@tiptap/extension-image'
import { TextStyle, Color } from '@tiptap/extension-text-style'
import Highlight from '@tiptap/extension-highlight'
import {
  Bold, Italic, Underline as UIcon, Strikethrough, List, ListOrdered, CheckSquare,
  Quote, Code, Heading1, Heading2, Heading3,   Undo, Redo, Image as ImageIcon, Mic, MicOff, Trash2,
  ChevronsDownUp, ChevronsUpDown,

} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { fileToDataUrl } from '../lib/image'
import { PARA_SPACING_MAX, PARA_SPACING_MIN, PARA_SPACING_STEP } from '../lib/spacing'

export interface RichTextEditorApi {
  pickImage: () => void
  captureImage: () => void
  toggleTaskList: () => void
  toggleListening: () => void
  setTextColor: (color: string | null) => void
  setTextHighlight: (color: string | null) => void
}

interface Props {
  content: any
  onChange: (json: any, html: string) => void
  /** False = mode lihat: tanpa toolbar dan teks tidak bisa diubah. */
  editable?: boolean
  /** True = tampilan ringkas ala Keep: tanpa bingkai, toolbar hanya bila diminta. */
  compact?: boolean
  /** Hanya dipakai saat compact: true = tampilkan bilah format. */
  showToolbar?: boolean
  /** Mengisi fungsi editor agar tombol luar (mis. menu +) bisa memanggilnya. */
  apiRef?: { current: RichTextEditorApi | null }
  /** Skala jarak antar paragraf (1 = normal). */
  paragraphSpacing?: number
  onParagraphSpacingChange?: (value: number) => void
}

export function RichTextEditor({ content, onChange, editable = true, compact = false, showToolbar = true, apiRef, paragraphSpacing = 1, onParagraphSpacingChange }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const [imgBusy, setImgBusy] = useState(false)
  const [imgError, setImgError] = useState<string | null>(null)
  const [listening, setListening] = useState(false)
  const [speechError, setSpeechError] = useState<string | null>(null)
  const recognitionRef = useRef<any>(null)
  // Rentang teks interim (sementara) yang sedang ditampilkan saat bicara.
  // Teks interim berikutnya mengganti rentang ini di tempat yang sama,
  // bukan menambah teks baru, supaya kata tidak terduplikasi.
  const speechAnchorRef = useRef<{ from: number; to: number; text: string } | null>(null)
  const editor = useEditor({
    extensions: [
      StarterKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: 'Catatan' }),
      Image.configure({ allowBase64: true }),
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
    ],
    content: content || { type: 'doc', content: [{ type: 'paragraph' }] },
    editable,
    editorProps: {
      attributes: {
        spellcheck: 'false',
        autocorrect: 'off',
        autocapitalize: 'sentences',
      },
    },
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

  // Mode lihat/ubah mengikuti prop editable.
  useEffect(() => {
    if (editor) editor.setEditable(editable, false)
  }, [editor, editable])

  // Biarkan komponen induk memanggil aksi editor (menu tambah, kotak centang, dll.).
  useEffect(() => {
    if (!apiRef || !editor) return
    apiRef.current = {
      pickImage: () => fileRef.current?.click(),
      captureImage: () => cameraRef.current?.click(),
      toggleTaskList: () => { editor.chain().focus().toggleTaskList().run() },
      toggleListening: () => toggleListening(),
      setTextColor: (color) => {
        // Tanpa pilihan teks, warnai seluruh isi catatan agar hasilnya langsung terlihat.
        const chain = editor.chain()
        if (editor.state.selection.empty) chain.selectAll()
        if (color) chain.setColor(color).run()
        else chain.unsetColor().run()
        const end = Math.min(editor.state.selection.to, editor.state.doc.content.size - 1)
        editor.commands.setTextSelection(end)
      },
      setTextHighlight: (color) => {
        const chain = editor.chain()
        if (editor.state.selection.empty) chain.selectAll()
        if (color) chain.setHighlight({ color }).run()
        else chain.unsetHighlight().run()
        const end = Math.min(editor.state.selection.to, editor.state.doc.content.size - 1)
        editor.commands.setTextSelection(end)
      },
    }
    return () => { apiRef.current = null }
  }, [apiRef, editor, listening])

  // Berhenti mendengarkan saat komponen dicopot (mis. pindah catatan).
  useEffect(() => {
    return () => {
      try { recognitionRef.current?.stop() } catch { /* sudah berhenti */ }
      recognitionRef.current = null
      speechAnchorRef.current = null
    }
  }, [])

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
    speechAnchorRef.current = null
    try {
      const rec = new Ctor()
      rec.lang = 'id-ID'
      rec.continuous = true
      rec.interimResults = true
      rec.maxAlternatives = 1
      rec.onresult = (event: any) => {
        let finalText = ''
        let interimText = ''
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i]
          const transcript = result?.[0]?.transcript ?? ''
          if (result?.isFinal) finalText += transcript
          else interimText += transcript
        }
        const finalPart = finalText.trim()
        const interimPart = interimText.trim()
        const finalStr = finalPart ? finalPart + ' ' : ''
        const interimStr = interimPart ? interimPart + ' ' : ''
        const toInsert = finalStr + interimStr
        if (!toInsert && !speechAnchorRef.current) return
        // Tentukan posisi sisip. Bila ada teks interim sebelumnya, hapus
        // rentangnya dulu lalu sisipkan di posisi yang sama (posisi kursor
        // saat bicara mulai). Rentang divalidasi terhadap isi dokumen:
        // bila pengguna mengetik manual di tengah, rentang tidak lagi
        // cocok dan kita pakai posisi pilihan (kursor) saat ini.
        const anchor = speechAnchorRef.current
        let from = editor.state.selection.from
        let validAnchor = false
        if (anchor && anchor.to <= editor.state.doc.content.size) {
          try {
            validAnchor = editor.state.doc.textBetween(anchor.from, anchor.to, '') === anchor.text
          } catch {
            validAnchor = false
          }
        }
        const chain = editor.chain()
        if (validAnchor && anchor) {
          chain.deleteRange({ from: anchor.from, to: anchor.to })
          from = anchor.from
        }
        if (toInsert) {
          chain.insertContentAt(from, { type: 'text', text: toInsert })
        }
        const interimFrom = from + finalStr.length
        speechAnchorRef.current = interimStr
          ? { from: interimFrom, to: interimFrom + interimStr.length, text: interimStr }
          : null
        const cursorPos = interimStr ? interimFrom + interimStr.length : from + toInsert.length
        chain.focus(cursorPos).run()
        // onUpdate editor sudah memanggil onChange; tidak perlu panggil lagi.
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
      rec.onend = () => {
        setListening(false)
        // Teks interim terakhir tetap di dokumen; lupakan rentangnya
        // supaya sesi berikutnya tidak menghapus teks tersebut.
        speechAnchorRef.current = null
      }
      recognitionRef.current = rec
      rec.start()
      setListening(true)
    } catch {
      setSpeechError('Tidak dapat memulai suara jadi teks.')
    }
  }

  const deleteSelectedImage = () => {
    if (!editor.isActive('image')) return
    editor.chain().focus().deleteSelection().run()
    onChange(editor.getJSON(), editor.getHTML())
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

  const showBar = editable && (!compact || showToolbar)

  return (
    <div className="flex flex-col h-full">
      {showBar && (
      <div className={compact ? "flex flex-wrap gap-1 p-1.5 mb-1 rounded-2xl bg-slate-100 dark:bg-slate-800" : "flex flex-wrap gap-1 p-2 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50"}>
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
        {editor.isActive('image') && (
          <button type='button' onClick={deleteSelectedImage} title="Hapus gambar yang dipilih" aria-label="Hapus gambar yang dipilih" className="p-2 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"><Trash2 className="w-4 h-4" /></button>
        )}
        <button className={btn(listening)} onClick={toggleListening} title={listening ? 'Berhenti mendengarkan' : 'Suara jadi teks'} aria-label="Suara jadi teks" aria-pressed={listening}>{listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}</button>
        <button className={btn(editor.isActive('blockquote'))} onClick={() => editor.chain().focus().toggleBlockquote().run()} title="Quote"><Quote className="w-4 h-4" /></button>
        <button className={btn(editor.isActive('codeBlock'))} onClick={() => editor.chain().focus().toggleCodeBlock().run()} title="Code"><Code className="w-4 h-4" /></button>
        <span className="w-px bg-slate-300 dark:bg-slate-600 mx-1" />
        <button className={btn(false)} onClick={() => editor.chain().focus().undo().run()} title="Undo"><Undo className="w-4 h-4" /></button>
        <button className={btn(false)} onClick={() => editor.chain().focus().redo().run()} title="Redo"><Redo className="w-4 h-4" /></button>
        <span className="w-px bg-slate-300 dark:bg-slate-600 mx-1" />
        <button
          type="button"
          className={`${btn(false)} disabled:opacity-40`}
          disabled={paragraphSpacing <= PARA_SPACING_MIN + 0.001}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { editor.commands.focus(); onParagraphSpacingChange?.(Math.max(PARA_SPACING_MIN, Math.round((paragraphSpacing - PARA_SPACING_STEP) * 100) / 100)) }}
          title="Rapatkan spasi paragraf"
          aria-label="Rapatkan spasi paragraf"
        ><ChevronsDownUp className="w-4 h-4" /></button>
        <button
          type="button"
          className={`${btn(false)} disabled:opacity-40`}
          disabled={paragraphSpacing >= PARA_SPACING_MAX - 0.001}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { editor.commands.focus(); onParagraphSpacingChange?.(Math.min(PARA_SPACING_MAX, Math.round((paragraphSpacing + PARA_SPACING_STEP) * 100) / 100)) }}
          title="Lebarkan spasi paragraf"
          aria-label="Lebarkan spasi paragraf"
        ><ChevronsUpDown className="w-4 h-4" /></button>
      </div>
      )}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void insertImageFile(f) }} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void insertImageFile(f) }} />
      {imgBusy && editable && <p className="px-4 py-1 text-xs text-stone-500" role="status">Memproses gambar…</p>}
      {listening && editable && <p className="px-4 py-1 text-xs text-indigo-600" role="status">Mendengarkan… silakan bicara. Klik mikrofon lagi untuk berhenti.</p>}
      {speechError && editable && <p className="px-4 py-1 text-xs text-red-600" role="alert">{speechError}</p>}
      {imgError && editable && <p className="px-4 py-1 text-xs text-red-600" role="alert">{imgError}</p>}
      {editable && editor.isActive('image') && (
        <p className="px-4 py-1 text-xs text-amber-700 dark:text-amber-300" role="status">
          Gambar dipilih. Tekan Backspace/Delete di keyboard, atau klik tombol tempat sampah merah di toolbar untuk menghapusnya.
        </p>
      )}
      <div
        className={`flex-1 overflow-auto prose dark:prose-invert max-w-none [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-xl ${compact ? 'px-0 py-1' : 'p-4'}`}
        onClick={(e) => {
          if (!editable) return
          const target = e.target as HTMLElement | null
          if (!target) return
          // Kotak centang dan gambar punya aksi sendiri; jangan pindahkan kursor.
          if (target.closest('input, button, a, label, img')) return
          // Tap di atas teks: biarkan ProseMirror menaruh kursor di titik yang disentuh.
          if (target.closest('.ProseMirror')) return
          const sel = window.getSelection()
          if (sel && !sel.isCollapsed) return
          // Tap di area kosong di luar teks: kursor ke awal bila kosong, atau ke akhir bila sudah ada tulisan.
          editor.chain().focus(editor.isEmpty ? 'start' : 'end').run()
        }}
      >
        <EditorContent editor={editor} className="min-h-full outline-none" />
      </div>
    </div>
  )
}