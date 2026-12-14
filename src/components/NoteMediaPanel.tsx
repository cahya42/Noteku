import { useRef, useState } from 'react'
import { Camera, Image as ImageIcon, Trash2, Wallet, CreditCard, ChevronDown, ScanLine, Loader2, Plus, Bell, Check } from 'lucide-react'
import type { Attachment, Finance, FinanceEntry, FinanceType } from '../types'
import { fileToAttachment, formatBytes, formatRupiah, todayKey } from '../lib/image'
import { recognizeReceipt, type ReceiptScan } from '../lib/receiptOcr'

const FINANCE_TITLE = 'Keuangan'
const CATEGORIES = ['Makanan', 'Transport', 'Belanja', 'Tagihan', 'Kesehatan', 'Hiburan', 'Gaji', 'Lainnya']

export const emptyEntry = (patch: Partial<FinanceEntry> = {}): FinanceEntry => ({
  id: crypto.randomUUID(),
  note: '',
  type: 'expense',
  amount: 0,
  category: '',
  date: todayKey(),
  merchant: '',
  ...patch,
})

export function financeEntries(f: Finance | null): FinanceEntry[] {
  if (!f) return []
  if (Array.isArray(f.entries) && f.entries.length) return f.entries
  return [emptyEntry({
    note: f.title && f.title !== FINANCE_TITLE ? f.title : '',
    type: f.type, amount: f.amount || 0, category: f.category || '', date: f.date || todayKey(), merchant: f.merchant || '',
    ...(f.dueDate ? { dueDate: f.dueDate } : {}), ...(f.paid !== undefined ? { paid: f.paid } : {}),
  })]
}

export function financeFromEntries(entries: FinanceEntry[]): Finance | null {
  const valid = entries.filter((e) => e.amount > 0 || e.note.trim() || e.category.trim() || e.merchant.trim())
  if (!valid.length) return null
  const last = valid[valid.length - 1]
  return {
    type: last.type, title: FINANCE_TITLE, amount: last.amount, category: last.category,
    date: last.date, merchant: last.merchant, entries: valid,
  }
}

export function financeDueItems(f: Finance | null): { entry: FinanceEntry; days: number }[] {
  const today = todayKey()
  return financeEntries(f)
    .filter((e) => e.dueDate && !e.paid && (e.amount > 0 || e.note || e.merchant))
    .map((entry) => ({ entry, days: Math.round((new Date(`${entry.dueDate}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86400000) }))
    .filter(({ days }) => days <= 7)
    .sort((a, b) => a.days - b.days)
}

interface Props {
  attachments: Attachment[]
  finance: Finance | null
  onAttachmentsChange: (next: Attachment[]) => void
  onFinanceChange: (next: Finance | null) => void
}

export function NoteMediaPanel({ attachments, finance, onAttachmentsChange, onFinanceChange }: Props) {
  // Panel ini hanya untuk bukti bayar. Gambar sisipan dokumen bukan bukti bayar.
  const proofs = attachments.filter((a) => a.kind === 'payment')
  const proofsById = new Map(proofs.map((a) => [a.id, a]))
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [proofOpen, setProofOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [scanMsg, setScanMsg] = useState<string | null>(null)
  const [scanningId, setScanningId] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [attachTarget, setAttachTarget] = useState<string | null>(null)

  const [entries, setEntries] = useState<FinanceEntry[]>(() => {
    const es = financeEntries(finance)
    return es.length ? es : [emptyEntry()]
  })

  const commit = (next: FinanceEntry[]) => {
    setEntries(next)
    onFinanceChange(financeFromEntries(next))
  }
  const patchEntry = (id: string, patch: Partial<FinanceEntry>) =>
    commit(entries.map((e) => (e.id === id ? { ...e, ...patch } : e)))
  const removeEntry = (id: string) => commit(entries.filter((e) => e.id !== id))
  const addEntry = () => commit([...entries, emptyEntry()])
  const setAmount = (id: string, raw: string) => {
    const digits = raw.replace(/[^\d]/g, '')
    patchEntry(id, { amount: digits ? Number(digits) : 0 })
  }

  const totalIncome = entries.filter((e) => e.type === 'income').reduce((s, e) => s + (e.amount || 0), 0)
  const totalExpense = entries.filter((e) => e.type === 'expense').reduce((s, e) => s + (e.amount || 0), 0)
  const hasRows = entries.some((e) => e.amount > 0 || e.note.trim() || e.category.trim() || e.merchant.trim() || e.dueDate)

  const applyScanTo = (scan: ReceiptScan, entry: FinanceEntry): FinanceEntry => ({
    ...entry,
    type: scan.typeHint ?? entry.type,
    amount: scan.amount ?? entry.amount,
    date: scan.date ?? entry.date,
    merchant: scan.merchant ?? entry.merchant,
  })

  const scanAttachment = async (att: Attachment, entryId?: string) => {
    setScanningId(att.id)
    setProgress(0)
    setScanMsg('Membaca nota…')
    try {
      const scan = await recognizeReceipt(att.dataUrl, setProgress)
      if (entryId) {
        setEntries((prev) => {
          const next = prev.map((e) => (e.id === entryId ? applyScanTo(scan, e) : e))
          onFinanceChange(financeFromEntries(next))
          return next
        })
      }
      if (scan.amount !== undefined || scan.date || scan.merchant) {
        const parts: string[] = []
        if (scan.amount !== undefined) parts.push(formatRupiah(scan.amount))
        if (scan.date) parts.push(scan.date)
        if (scan.merchant) parts.push(scan.merchant)
        setScanMsg(`Nota terbaca: ${parts.join(' · ')}. Periksa lagi sebelum simpan.`)
      } else {
        setScanMsg('Teks nota tidak terbaca jelas. Isi keterangan, jumlah, tanggal, dan toko secara manual.')
      }
    } catch {
      setScanMsg('Tidak bisa membaca nota. Isi keterangan, jumlah, tanggal, dan toko secara manual.')
    } finally {
      setScanningId(null)
      setProgress(0)
    }
  }

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    setError(null)
    setScanMsg(null)
    try {
      const added: Attachment[] = []
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue
        added.push(await fileToAttachment(file, 'payment'))
      }
      if (!added.length) {
        setError('Pilih file gambar.')
        return
      }
      onAttachmentsChange([...attachments, ...added])
      const targetId = attachTarget
      let nextEntries = entries
      if (targetId) {
        const entry = entries.find((e) => e.id === targetId)
        if (entry) {
          nextEntries = entries.map((e) => (e.id === targetId ? { ...e, attachmentId: added[0].id } : e))
          setEntries(nextEntries)
          onFinanceChange(financeFromEntries(nextEntries))
        }
      }
      for (const att of added) {
        await scanAttachment(att, targetId ?? nextEntries[0]?.id)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menambahkan bukti bayar.')
    } finally {
      setBusy(false)
      setAttachTarget(null)
    }
  }

  const remove = (id: string) => {
    onAttachmentsChange(attachments.filter((a) => a.id !== id))
    const next = entries.map((e) => (e.attachmentId === id ? { ...e, attachmentId: undefined } : e))
    commit(next)
  }

  const today = todayKey()
  const dueSoon = entries.filter((e) => e.dueDate && !e.paid && e.dueDate <= today)

  const inputCls = 'w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-900 dark:text-amber-50'
  const labelCls = 'mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400'

  return (
    <div className='space-y-5'>
      <section className='rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-stone-800'>
        <h3 className='mb-1 flex items-center gap-2 font-semibold text-stone-900 dark:text-amber-50'>
          <Wallet className='h-5 w-5 text-indigo-500' /> Keuangan
        </h3>
        <p className='mb-3 text-sm text-stone-500 dark:text-stone-400'>
          Satu catatan “Keuangan” dapat berisi banyak baris. Tambahkan bukti bayar di bawah, lalu jumlah, tanggal, dan toko terisi otomatis bila nota terbaca.
        </p>
        <label className='mb-3 block max-w-xs'>
          <span className={labelCls}>Judul</span>
          <input value={FINANCE_TITLE} readOnly aria-readonly='true' className='w-full cursor-default rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-700 outline-none dark:border-stone-700 dark:bg-stone-900 dark:text-amber-100' />
        </label>

        {dueSoon.length > 0 && (
          <p className='mb-3 flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200' role='status'>
            <Bell className='h-4 w-4 shrink-0' /> {dueSoon.length} baris sudah jatuh tempo atau lewat.
          </p>
        )}

        <div className='space-y-3'>
          {entries.map((e, idx) => {
            const proof = e.attachmentId ? proofsById.get(e.attachmentId) : undefined
            return (
              <div key={e.id} className='rounded-xl border border-stone-200 p-3 dark:border-stone-700'>
                <div className='mb-2 flex flex-wrap items-center gap-2'>
                  <span className='text-xs font-semibold text-stone-400'>Baris {idx + 1}</span>
                  <div className='flex gap-1'>
                    {(['expense', 'income'] as FinanceType[]).map((t) => (
                      <button key={t} type='button' onClick={() => patchEntry(e.id, { type: t })}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium ${e.type === t ? (t === 'expense' ? 'bg-red-500 text-white' : 'bg-emerald-500 text-white') : 'bg-stone-100 text-stone-700 dark:bg-stone-700 dark:text-amber-100'}`}>
                        {t === 'expense' ? 'Pengeluaran' : 'Pemasukan'}
                      </button>
                    ))}
                  </div>
                  <button type='button' onClick={() => patchEntry(e.id, { paid: !e.paid })}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${e.paid ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200' : 'bg-stone-100 text-stone-600 dark:bg-stone-700 dark:text-amber-100'}`}>
                    <Check className='h-3 w-3' /> {e.paid ? 'Sudah dibayar' : 'Tandai dibayar'}
                  </button>
                  {entries.length > 1 && (
                    <button type='button' onClick={() => removeEntry(e.id)} className='ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'>
                      <Trash2 className='h-3.5 w-3.5' /> Hapus baris
                    </button>
                  )}
                </div>
                <div className='grid grid-cols-2 gap-2'>
                  <label className='col-span-2 block'>
                    <span className={labelCls}>Keterangan</span>
                    <input value={e.note} onChange={(ev) => patchEntry(e.id, { note: ev.target.value })} placeholder='mis. Beli obat, Bayar hutang, Terima gaji' className={inputCls} />
                  </label>
                  <label className='block'>
                    <span className={labelCls}>Jumlah (Rp)</span>
                    <input value={e.amount ? e.amount.toLocaleString('id-ID') : ''} inputMode='numeric' onChange={(ev) => setAmount(e.id, ev.target.value)} placeholder='0' className={inputCls} />
                  </label>
                  <label className='block'>
                    <span className={labelCls}>Tanggal</span>
                    <input type='date' value={e.date || todayKey()} onChange={(ev) => patchEntry(e.id, { date: ev.target.value })} className={inputCls} />
                  </label>
                  <label className='block'>
                    <span className={labelCls}>Kategori</span>
                    <input value={e.category} onChange={(ev) => patchEntry(e.id, { category: ev.target.value })} list='finance-categories' placeholder='mis. Makanan' className={inputCls} />
                  </label>
                  <label className='block'>
                    <span className={labelCls}>Toko / sumber</span>
                    <input value={e.merchant} onChange={(ev) => patchEntry(e.id, { merchant: ev.target.value })} placeholder='mis. Indomaret' className={inputCls} />
                  </label>
                  <label className='block'>
                    <span className={labelCls}>Jatuh tempo (opsional)</span>
                    <input type='date' value={e.dueDate || ''} onChange={(ev) => patchEntry(e.id, { dueDate: ev.target.value || undefined })} className={inputCls} />
                  </label>
                  <div className='flex items-end pb-0.5'>
                    {e.dueDate && !e.paid && (
                      <span className={`inline-flex items-center gap-1 text-xs ${e.dueDate <= today ? 'font-semibold text-red-600' : 'text-amber-600'}`}>
                        <Bell className='h-3.5 w-3.5' /> {e.dueDate <= today ? `Jatuh tempo ${e.dueDate}` : `Jatuh tempo ${e.dueDate}`}
                      </span>
                    )}
                  </div>
                </div>
                <div className='mt-2 flex flex-wrap items-center gap-2'>
                  {proof ? (
                    <span className='inline-flex items-center gap-2 text-xs text-stone-600 dark:text-amber-100'>
                      <img src={proof.dataUrl} alt={proof.name} className='h-9 w-12 rounded object-cover' />
                      Bukti: <span className='max-w-40 truncate'>{proof.name}</span>
                      <button type='button' onClick={() => { setAttachTarget(e.id); galleryRef.current?.click() }} className='text-indigo-600 hover:underline'>Ganti</button>
                      <button type='button' onClick={() => remove(proof.id)} className='inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40' aria-label={`Hapus bukti pada baris ${idx + 1}`}>
                        <Trash2 className='h-3.5 w-3.5' /> Hapus
                      </button>
                    </span>
                  ) : (
                    <button type='button' disabled={busy} onClick={() => { setAttachTarget(e.id); galleryRef.current?.click() }}
                      className='inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-stone-600 dark:text-amber-100 dark:hover:bg-stone-800'>
                      <ImageIcon className='h-3.5 w-3.5' /> Tambah bukti baris ini
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
        <datalist id='finance-categories'>
          {CATEGORIES.map((c) => <option key={c} value={c} />)}
        </datalist>

        <div className='mt-3 flex flex-wrap items-center gap-2'>
          <button type='button' onClick={addEntry} className='inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-600'>
            <Plus className='h-4 w-4' /> Tambah baris transaksi
          </button>
          {hasRows && (
            <button type='button' onClick={() => commit([emptyEntry()])} className='rounded-xl px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'>
              Kosongkan semua baris
            </button>
          )}
        </div>

        {(totalIncome > 0 || totalExpense > 0) && (
          <div className='mt-3 space-y-0.5 text-sm'>
            <p className='flex justify-between'><span>Pemasukan</span><span className='font-medium text-emerald-600'>{formatRupiah(totalIncome)}</span></p>
            <p className='flex justify-between'><span>Pengeluaran</span><span className='font-medium text-red-600'>{formatRupiah(totalExpense)}</span></p>
            <p className='flex justify-between border-t border-stone-100 pt-1 font-semibold dark:border-stone-700'><span>Saldo catatan ini</span><span>{formatRupiah(totalIncome - totalExpense)}</span></p>
          </div>
        )}
      </section>

      <section className='rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-stone-800'>
        <button type='button' onClick={() => setProofOpen((o) => !o)} aria-expanded={proofOpen}
          className='flex w-full items-center gap-2 text-left font-semibold text-stone-900 dark:text-amber-50'>
          <CreditCard className='h-5 w-5 text-indigo-500' /> Bukti bayar
          {proofs.length > 0 && <span className='rounded-full bg-indigo-500 px-1.5 text-[11px] text-white'>{proofs.length}</span>}
          <ChevronDown className={`ml-auto h-4 w-4 text-stone-400 transition ${proofOpen ? 'rotate-180' : ''}`} />
        </button>

        {proofOpen && (
          <div className='mt-3'>
            {error && <p className='mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200'>{error}</p>}
            <div className='flex flex-wrap gap-2'>
              <button type='button' disabled={busy} onClick={() => { setAttachTarget(null); cameraRef.current?.click() }} className='inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50'>
                <Camera className='h-4 w-4' /> Foto atau scan
              </button>
              <button type='button' disabled={busy} onClick={() => { setAttachTarget(null); galleryRef.current?.click() }} className='inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-stone-600 dark:text-amber-100 dark:hover:bg-stone-800'>
                <ImageIcon className='h-4 w-4' /> Pilih dari galeri / media
              </button>
            </div>
            <p className='mt-2 text-xs text-stone-400'>
              Setelah foto ditambahkan, teks nota dibaca di perangkat ini. Bila Anda menekan “Tambah bukti” pada satu baris, foto itu terikat ke baris tersebut. Pembacaan pertama butuh internet untuk mengunduh mesin baca; hasilnya tetap bisa diperiksa dan diubah manual.
            </p>
            <input ref={cameraRef} type='file' accept='image/*' capture='environment' className='hidden' onChange={(e) => { void addFiles(e.target.files); e.target.value = '' }} />
            <input ref={galleryRef} type='file' accept='image/*' multiple className='hidden' onChange={(e) => { void addFiles(e.target.files); e.target.value = '' }} />

            {scanMsg && (
              <p className='mt-3 rounded-xl bg-indigo-50 px-3 py-2 text-sm text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200' role='status'>
                {scanMsg}{scanningId && progress > 0 ? ` ${progress}%` : ''}
              </p>
            )}

            {proofs.length === 0 ? (
              <p className='mt-4 text-sm text-stone-400'>Belum ada bukti bayar. Bukti bayar disimpan di perangkat ini dan ikut diekspor ke JSON.</p>
            ) : (
              <div className='mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3'>
                {proofs.map((a) => {
                  const row = entries.find((e) => e.attachmentId === a.id)
                  return (
                    <figure key={a.id} className='overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700'>
                      <img src={a.dataUrl} alt={a.name} className='h-32 w-full object-cover' />
                      <figcaption className='p-2'>
                        <p className='flex items-center gap-1 text-xs font-medium text-stone-700 dark:text-amber-100'>
                          <CreditCard className='h-3.5 w-3.5' /> Bukti bayar{row ? ` · ${row.note || row.category || 'baris'}` : ''}
                        </p>
                        <p className='mt-0.5 truncate text-xs text-stone-400'>{a.name} · {formatBytes(a.size)}</p>
                        <div className='mt-1 flex flex-wrap gap-1'>
                          <button type='button' disabled={scanningId === a.id} onClick={() => { void scanAttachment(a, row?.id ?? entries[0]?.id) }}
                            className='inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-indigo-600 hover:bg-indigo-50 disabled:opacity-50 dark:hover:bg-indigo-950/40'>
                            {scanningId === a.id ? <Loader2 className='h-3.5 w-3.5 animate-spin' /> : <ScanLine className='h-3.5 w-3.5' />}
                            Baca nota
                          </button>
                          <button type='button' onClick={() => remove(a.id)} className='inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'>
                            <Trash2 className='h-3.5 w-3.5' /> Hapus
                          </button>
                        </div>
                      </figcaption>
                    </figure>
                  )
                })}
              </div>
            )}
            {busy && <p className='mt-2 text-sm text-stone-500'>Memproses bukti bayar…</p>}
          </div>
        )}
      </section>
    </div>
  )
}
