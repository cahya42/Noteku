import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import { Table } from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Bold, Italic, Underline as UIcon, Strikethrough, List, ListOrdered, CheckSquare,
  Quote, Code, Table as TableIcon, Heading1, Heading2, Heading3, Undo, Redo,
} from 'lucide-react'
import { useEffect } from 'react'

interface Props {
  content: any
  onChange: (json: any, html: string) => void
}

export function RichTextEditor({ content, onChange }: Props) {
  const editor = useEditor({
    extensions: [
      StarterKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableCell,
      TableHeader,
      Placeholder.configure({ placeholder: 'Mulai menulis...' }),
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
        <button className={btn(editor.isActive('blockquote'))} onClick={() => editor.chain().focus().toggleBlockquote().run()} title="Quote"><Quote className="w-4 h-4" /></button>
        <button className={btn(editor.isActive('codeBlock'))} onClick={() => editor.chain().focus().toggleCodeBlock().run()} title="Code"><Code className="w-4 h-4" /></button>
        <button className={btn(false)} onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} title="Tabel"><TableIcon className="w-4 h-4" /></button>
        <span className="w-px bg-slate-300 dark:bg-slate-600 mx-1" />
        <button className={btn(false)} onClick={() => editor.chain().focus().undo().run()} title="Undo"><Undo className="w-4 h-4" /></button>
        <button className={btn(false)} onClick={() => editor.chain().focus().redo().run()} title="Redo"><Redo className="w-4 h-4" /></button>
      </div>
      <div className="flex-1 overflow-auto p-4 prose dark:prose-invert max-w-none">
        <EditorContent editor={editor} className="min-h-full outline-none" />
      </div>
    </div>
  )
}