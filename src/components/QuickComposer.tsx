import { useState } from 'react'
import { Check, Folder, Pin, X } from 'lucide-react'
import type { NoteColor } from '../types'

interface Props {
  folders: string[]
  onCreate: (title: string, body: string, color: NoteColor, folder: string, pinned: boolean) => Promise<void>
}

const colors: { value: NoteColor; hex: string; label: string }[] = [
  { value: 'default', hex: '#fef3c7', label: 'Krem' },
  { value: 'red', hex: '#fecaca', label: 'Merah' },
  { value: 'orange', hex: '#fed7aa', label: 'Oranye' },
  { value: 'yellow', hex: '#fef08a', label: 'Kuning' },
  { value: 'green', hex: '#bbf7d0', label: 'Hijau' },
  { value: 'teal', hex: '#99f6e4', label: 'Teal' },
  { value: 'blue', hex: '#bfdbfe', label: 'Biru' },
  { value: 'purple', hex: '#ddd6fe', label: 'Ungu' },
  { value: 'pink', hex: '#fbcfe8', label: 'Merah muda' },
  { value: 'gray', hex: '#e5e7eb', label: 'Abu-abu' },
]

const colorCard: Record<NoteColor, string> = {
  default: 'bg-amber-50 dark:bg-stone-800',
  red: 'bg-red-50 dark:bg-red-950/40',
  orange: 'bg-orange-50 dark:bg-orange-950/40',
  yellow: 'bg-yellow-50 dark:bg-yellow-950/40',
  green: 'bg-green-50 dark:bg-green-950/40',
  teal: 'bg-teal-50 dark:bg-teal-950/40',
  blue: 'bg-blue-50 dark:bg-blue-950/40',
  purple: 'bg-purple-50 dark:bg-purple-950/40',
  pink: 'bg-pink-50 dark:bg-pink-950/40',
  gray: 'bg-gray-50 dark:bg-gray-900/50',
}

export function QuickComposer({ folders, onCreate }: Props) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [color, setColor] = useState<NoteColor>('default')
  const [folder, setFolder] = useState('')
  const [pinned, setPinned] = useState(false)
  const [saving, setSaving] = useState(false)

  const canSave = (title.trim().length > 0 || body.trim().length > 0) && !saving

  const save = async () => {
    if (!canSave) return
    setSaving(true)
    try {
      await onCreate(title.trim(), body.trim(), color, folder.trim(), pinned)
      setTitle('')
      setBody('')
      setColor('default')
      setFolder('')
      setPinned(false)
      setOpen(false)
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className='w-full rounded-2xl border border-stone-200/80 bg-white/90 px-4 py-3 text-left text-stone-400 shadow-sm transition hover:shadow-md dark:border-stone-700 dark:bg-stone-800/90 dark:text-stone-400'
      >
        Buat catatan...
      </button>
    )
  }

  return (
    <div className={`rounded-2xl border border-stone-200/80 p-3 shadow-lg dark:border-stone-700 ${colorCard[color]}`}>
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder='Judul'
        className='w-full bg-transparent px-1 text-base font-semibold text-stone-900 outline-none placeholder:text-stone-400 dark:text-amber-50'
      />
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder='Tulis catatan...'
        rows={3}
        className='mt-2 w-full resize-none bg-transparent px-1 text-sm text-stone-800 outline-none placeholder:text-stone-400 dark:text-amber-100'
      />
      <div className='mt-1 flex items-center gap-1.5 px-1'>
        <Folder className='h-3.5 w-3.5 shrink-0 text-stone-400' />
        <input
          value={folder}
          onChange={(e) => setFolder(e.target.value)}
          list='quick-folder-options'
          placeholder='Folder (opsional)'
          className='w-full bg-transparent text-xs text-stone-700 outline-none placeholder:text-stone-400 dark:text-amber-100'
        />
        <datalist id='quick-folder-options'>
          {folders.map((f) => <option key={f} value={f} />)}
        </datalist>
      </div>
      <div className='mt-2 flex flex-wrap items-center gap-1'>
        {colors.map((option) => (
          <button
            key={option.value}
            onClick={() => setColor(option.value)}
            title={option.label}
            aria-label={option.label}
            className={`h-6 w-6 rounded-full border-2 ${color === option.value ? 'border-stone-800 dark:border-amber-50' : 'border-transparent'}`}
            style={{ background: option.hex }}
          />
        ))}
        <div className='ml-auto flex items-center gap-2'>
          <button
            type='button'
            onClick={() => setPinned((v) => !v)}
            aria-pressed={pinned}
            aria-label={pinned ? 'Lepas sematan' : 'Sematkan catatan ini'}
            title={pinned ? 'Disematkan. Klik untuk melepas.' : 'Sematkan catatan ini'}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm ${pinned ? 'bg-indigo-500 text-white hover:bg-indigo-600' : 'text-stone-600 hover:bg-stone-200/60 dark:text-amber-100 dark:hover:bg-stone-700'}`}
          >
            <Pin className='h-4 w-4' />
            <span className='hidden sm:inline'>{pinned ? 'Disematkan' : 'Sematkan'}</span>
          </button>
          <button
            onClick={() => setOpen(false)}
            className='inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm text-stone-600 hover:bg-stone-200/60 dark:text-amber-100 dark:hover:bg-stone-700'
          >
            <X className='h-4 w-4' /> Tutup
          </button>
          <button
            onClick={() => void save()}
            disabled={!canSave}
            className='inline-flex items-center gap-1 rounded-lg bg-indigo-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50'
          >
            <Check className='h-4 w-4' /> {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </div>
    </div>
  )
}
