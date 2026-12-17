import { ArrowLeft, Mic, Trash2 } from 'lucide-react'
import type { Note } from '../types'
import { formatBytes } from '../lib/image'

interface Props {
  note: Note
  onBack: () => void
  onDelete: (id: string) => void
}

/** Halaman hasil rekaman suara. Dibuka dari ikon rekaman di beranda. */
export function AudioNoteView({ note, onBack, onDelete }: Props) {
  const audios = (note.attachments ?? []).filter((a) => a.kind === 'audio')
  const created = new Date(note.createdAt).toLocaleString('id-ID', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })

  return (
    <div className='flex min-h-screen flex-col bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-stone-900 dark:via-amber-950 dark:to-stone-900'>
      <header className='sticky top-0 z-10 border-b border-slate-200/70 bg-white/85 shadow-sm backdrop-blur-md dark:border-slate-700/70 dark:bg-slate-900/85'>
        <div className='mx-auto flex max-w-3xl items-center gap-2 px-2 py-2 sm:px-4 sm:py-3'>
          <button onClick={onBack} aria-label='Kembali ke beranda' title='Kembali ke beranda' className='shrink-0 rounded-lg p-2 text-stone-700 hover:bg-slate-100 dark:text-amber-50 dark:hover:bg-slate-800'>
            <ArrowLeft className='h-5 w-5' />
          </button>
          <h1 className='min-w-0 flex-1 truncate text-base font-semibold text-stone-900 dark:text-amber-50 sm:text-lg'>{note.title || 'Rekaman suara'}</h1>
          <button
            onClick={() => onDelete(note.id)}
            aria-label='Hapus rekaman'
            title='Hapus rekaman'
            className='inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-red-500 px-3 py-2 text-sm font-medium text-white hover:bg-red-600'
          >
            <Trash2 className='h-4 w-4' />
            <span className='hidden sm:inline'>Hapus</span>
          </button>
        </div>
      </header>

      <main className='mx-auto w-full max-w-3xl flex-1 px-3 py-5 sm:px-4'>
        <div className='rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-stone-800'>
          <div className='mb-4 flex items-center gap-3'>
            <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white'>
              <Mic className='h-5 w-5' />
            </span>
            <div className='min-w-0'>
              <p className='truncate font-semibold text-stone-900 dark:text-amber-50'>{note.title || 'Rekaman suara'}</p>
              <p className='text-xs text-stone-500 dark:text-stone-400'>{created}</p>
            </div>
          </div>

          {audios.length === 0 ? (
            <p className='text-sm text-stone-500 dark:text-stone-400'>File rekaman tidak ditemukan.</p>
          ) : (
            <div className='space-y-3'>
              {audios.map((a) => (
                <div key={a.id} className='rounded-xl border border-stone-200 p-3 dark:border-stone-700'>
                  <audio controls src={a.dataUrl} className='w-full' />
                  <p className='mt-2 truncate text-xs text-stone-400'>{a.name} · {formatBytes(a.size)}</p>
                </div>
              ))}
            </div>
          )}

          <p className='mt-4 text-xs leading-snug text-stone-500 dark:text-stone-400'>
            Rekaman ini disimpan di perangkat saja. Menghapus rekaman akan menghapus file audionya juga.
          </p>
        </div>
      </main>
    </div>
  )
}
