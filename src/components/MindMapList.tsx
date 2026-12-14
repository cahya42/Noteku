import type { MindMap } from '../types'

interface Props {
  mindmap: MindMap
  title?: string
}

export function MindMapList({ mindmap, title }: Props) {
  const nodes = mindmap.nodes || []
  const edges = mindmap.edges || []
  const labelOf = (id: string) => nodes.find((n) => n.id === id)?.data.label || '(node hilang)'

  if (nodes.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-stone-500 dark:text-stone-300">
        <p>Belum ada node. Tambahkan node di tampilan Peta Alur, lalu daftar ini akan terisi otomatis.</p>
      </div>
    )
  }

  return (
    <div className="h-full overflow-y-auto bg-white p-5 dark:bg-slate-800">
      <h2 className="mb-1 text-lg font-semibold text-stone-900 dark:text-amber-50">{title || 'Peta alur sebagai daftar'}</h2>
      <p className="mb-4 text-sm text-stone-500 dark:text-stone-400">{nodes.length} langkah · {edges.length} hubungan</p>

      <ol className="space-y-2">
        {nodes.map((n, i) => (
          <li key={n.id} className="flex items-start gap-3 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
            <span
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
              style={{ background: n.data.color || '#6366f1' }}
            >
              {i + 1}
            </span>
            <span className="min-w-0">
              <span className="block break-words text-sm font-medium text-stone-900 dark:text-amber-50">{n.data.label || '(tanpa label)'}</span>
              {edges.filter((e) => e.target === n.id).map((e) => (
                <span key={e.id} className="block text-xs text-stone-500 dark:text-stone-400">← dari {labelOf(e.source)}{e.label ? ` (${e.label})` : ''}</span>
              ))}
              {edges.filter((e) => e.source === n.id).map((e) => (
                <span key={e.id} className="block text-xs text-stone-500 dark:text-stone-400">→ ke {labelOf(e.target)}{e.label ? ` (${e.label})` : ''}</span>
              ))}
            </span>
          </li>
        ))}
      </ol>

      {edges.length > 0 && (
        <>
          <h3 className="mb-2 mt-5 text-sm font-semibold text-stone-900 dark:text-amber-50">Hubungan</h3>
          <ul className="space-y-1 text-sm text-stone-700 dark:text-stone-200">
            {edges.map((e) => (
              <li key={e.id} className="break-words">• {labelOf(e.source)} → {labelOf(e.target)}{e.label ? ` — ${e.label}` : ''}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
