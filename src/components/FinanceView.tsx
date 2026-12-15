import { Wallet, CreditCard, Bell, Check, CalendarDays, Store } from 'lucide-react'
import type { Attachment, Finance } from '../types'
import { formatRupiah } from '../lib/image'
import { financeEntries } from './NoteMediaPanel'

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

function formatDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '')
  if (!m) return value || ''
  const month = MONTHS[Number(m[2]) - 1]
  return month ? `${Number(m[3])} ${month} ${m[1]}` : value
}

interface Props {
  finance: Finance | null
  attachments: Attachment[]
}

/** Tampilan baca Keuangan: ringkasan, daftar baris transaksi, dan bukti bayar. */
export function FinanceView({ finance, attachments }: Props) {
  const entries = financeEntries(finance).filter(
    (e) => e.amount > 0 || e.note.trim() || e.category.trim() || e.merchant.trim() || e.dueDate,
  )
  const proofs = attachments.filter((a) => a.kind === 'payment')
  const proofsById = new Map(proofs.map((a) => [a.id, a]))
  const totalIncome = entries.filter((e) => e.type === 'income').reduce((s, e) => s + (e.amount || 0), 0)
  const totalExpense = entries.filter((e) => e.type === 'expense').reduce((s, e) => s + (e.amount || 0), 0)
  const balance = totalIncome - totalExpense

  if (entries.length === 0 && proofs.length === 0) {
    return <p className="text-center text-sm text-stone-500 dark:text-stone-300">Belum ada transaksi keuangan.</p>
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Wallet className="h-5 w-5 text-indigo-500" />
        <h2 className="text-base font-semibold text-stone-900 dark:text-amber-50">Keuangan</h2>
      </div>

      {entries.length > 0 && (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="min-w-0 rounded-xl bg-emerald-50 p-3 dark:bg-emerald-950/40">
              <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-300">Pemasukan</p>
              <p className="mt-0.5 break-words text-sm font-semibold text-emerald-700 dark:text-emerald-200">{formatRupiah(totalIncome)}</p>
            </div>
            <div className="min-w-0 rounded-xl bg-red-50 p-3 dark:bg-red-950/40">
              <p className="text-[11px] font-medium uppercase tracking-wide text-red-700 dark:text-red-300">Pengeluaran</p>
              <p className="mt-0.5 break-words text-sm font-semibold text-red-700 dark:text-red-200">{formatRupiah(totalExpense)}</p>
            </div>
            <div className="min-w-0 rounded-xl bg-slate-100 p-3 dark:bg-slate-900/50">
              <p className="text-[11px] font-medium uppercase tracking-wide text-stone-600 dark:text-stone-300">Saldo</p>
              <p className={`mt-0.5 break-words text-sm font-semibold ${balance < 0 ? 'text-red-600 dark:text-red-300' : 'text-stone-900 dark:text-amber-50'}`}>{formatRupiah(balance)}</p>
            </div>
          </div>

          <ul className="space-y-2">
            {entries.map((e) => {
              const proof = e.attachmentId ? proofsById.get(e.attachmentId) : undefined
              const isIncome = e.type === 'income'
              const label = e.note.trim() || e.category.trim() || e.merchant.trim() || (isIncome ? 'Pemasukan' : 'Pengeluaran')
              return (
                <li key={e.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                  <div className="flex items-start gap-3">
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${isIncome ? 'bg-emerald-500' : 'bg-red-500'}`} />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold text-stone-900 dark:text-amber-50">{label}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-stone-300">
                        {e.date && <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{formatDate(e.date)}</span>}
                        {e.category && <span>{e.category}</span>}
                        {e.merchant && <span className="inline-flex items-center gap-1"><Store className="h-3.5 w-3.5" />{e.merchant}</span>}
                      </div>
                      {(e.dueDate || e.paid) && (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                          {e.dueDate && (
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300"><Bell className="h-3.5 w-3.5" />Jatuh tempo {formatDate(e.dueDate)}</span>
                          )}
                          {e.paid && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200"><Check className="h-3 w-3" />Sudah dibayar</span>
                          )}
                        </div>
                      )}
                      {proof && (
                        <a href={proof.dataUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-2 rounded-lg border border-slate-200 p-1 pr-2 text-xs text-stone-600 hover:bg-slate-50 dark:border-slate-700 dark:text-amber-100 dark:hover:bg-slate-800" title="Buka bukti bayar">
                          <img src={proof.dataUrl} alt={proof.name} className="h-10 w-14 rounded object-cover" />
                          <span className="inline-flex items-center gap-1"><CreditCard className="h-3.5 w-3.5" /> Bukti bayar</span>
                        </a>
                      )}
                    </div>
                    <p className={`shrink-0 text-right text-sm font-semibold ${isIncome ? 'text-emerald-600 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'}`}>
                      {isIncome ? '+' : '−'}{formatRupiah(e.amount || 0)}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}

      {proofs.length > 0 && (
        <section>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-amber-50">
            <CreditCard className="h-4 w-4 text-indigo-500" /> Bukti bayar
            <span className="rounded-full bg-indigo-500 px-1.5 text-[11px] text-white">{proofs.length}</span>
          </h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {proofs.map((a) => {
              const row = entries.find((e) => e.attachmentId === a.id)
              return (
                <figure key={a.id} className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                  <a href={a.dataUrl} target="_blank" rel="noreferrer" title="Buka bukti bayar">
                    <img src={a.dataUrl} alt={a.name} className="h-32 w-full object-cover" />
                  </a>
                  <figcaption className="p-2 text-xs text-stone-600 dark:text-stone-300">
                    <span className="block truncate font-medium text-stone-700 dark:text-amber-100">{row ? (row.note.trim() || row.category.trim() || 'Bukti bayar') : a.name}</span>
                    <span className="block truncate text-stone-400">{a.name}</span>
                  </figcaption>
                </figure>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
