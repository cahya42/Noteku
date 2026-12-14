import { useRef, useState } from 'react'
import { Camera, Image as ImageIcon, Trash2, Wallet, CreditCard, ChevronDown, ScanLine, Loader2 } from 'lucide-react'
import type { Attachment, Finance, FinanceType } from '../types'
import { fileToAttachment, formatBytes, formatRupiah, todayKey } from '../lib/image'
import { recognizeReceipt, type ReceiptScan } from '../lib/receiptOcr'

interface Props {
  attachments: Attachment[]
  finance: Finance | null
  onAttachmentsChange: (next: Attachment[]) => void
  onFinanceChange: (next: Finance | null) => void
}

export function NoteMediaPanel({ attachments, finance, onAttachmentsChange, onFinanceChange }: Props) {
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [proofOpen, setProofOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [scanMsg, setScanMsg] = useState<string | null>(null)
  const [scanningId, setScanningId] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)

  const applyScan = (scan: ReceiptScan, current: Finance | null): Finance | null => {
    if (scan.amount === undefined && !scan.date && !scan.merchant && !scan.typeHint) return current
    const base: Finance = current ?? { type: 'expense', title: '', amount: 0, category: '', date: todayKey(), merchant: '' }
    return {
      ...base,
      type: scan.typeHint ?? base.type,
      amount: scan.amount ?? base.amount,
      date: scan.date ?? base.date,
      merchant: scan.merchant ?? base.merchant,
    }
  }

  const scanAttachment = async (att: Attachment, current: Finance | null): Promise<Finance | null> => {
    setScanningId(att.id)
    setProgress(0)
    setScanMsg('Membaca nota…')
    try {
      const scan = await recognizeReceipt(att.dataUrl, setProgress)
      const next = applyScan(scan, current)
      if (next) onFinanceChange(next)
      if (scan.amount !== undefined || scan.date || scan.merchant) {
        const parts: string[] = []
        if (scan.amount !== undefined) parts.push(formatRupiah(scan.amount))
        if (scan.date) parts.push(scan.date)
        if (scan.merchant) parts.push(scan.merchant)
        setScanMsg(`Nota terbaca: ${parts.join(' · ')}. Periksa lagi sebelum simpan.`)
      } else {
        setScanMsg('Teks nota tidak terbaca jelas. Isi jumlah, tanggal, dan toko secara manual.')
      }
      return next
    } catch {
      setScanMsg('Tidak bisa membaca nota. Isi jumlah, tanggal, dan toko secara manual.')
      return current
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
      let working = finance
      for (const att of added) {
        working = await scanAttachment(att, working)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menambahkan bukti bayar.')
    } finally {
      setBusy(false)
    }
  }

  const remove = (id: string) => onAttachmentsChange(attachments.filter((a) => a.id !== id))

  const patchFinance = (patch: Partial<Finance>) => {
    const base: Finance = finance ?? { type: 'expense', title: '', amount: 0, category: '', date: todayKey(), merchant: '' }
    onFinanceChange({ ...base, ...patch })
  }

  const setAmount = (raw: string) => {
    const digits = raw.replace(/[^\d]/g, '')
    patchFinance({ amount: digits ? Number(digits) : 0 })
  }

  const clearFinance = () => onFinanceChange(null)
  const hasFinance = Boolean(finance && (finance.amount > 0 || finance.category || finance.merchant || finance.title.trim()))

  return (
    <div className='space-y-5'>
      <section className='rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-stone-800'>
        <h3 className='mb-1 flex items-center gap-2 font-semibold text-stone-900 dark:text-amber-50'>
          <Wallet className='h-5 w-5 text-indigo-500' /> Catat Keuangan
        </h3>
        <p className='mb-3 text-sm text-stone-500 dark:text-stone-400'>
          Isi nama transaksi, jumlah, dan kategori untuk pemasukan atau pengeluaran. Tambahkan bukti bayar di bawah, lalu jumlah, tanggal, dan toko akan terisi otomatis bila nota terbaca.
        </p>
        <div className='flex flex-wrap gap-2'>
          {(['expense', 'income'] as FinanceType[]).map((t) => (
            <button
              key={t}
              type='button'
              onClick={() => patchFinance({ type: t })}
              className={`rounded-xl px-3 py-1.5 text-sm font-medium ${(finance?.type ?? 'expense') === t ? (t === 'expense' ? 'bg-red-500 text-white' : 'bg-emerald-500 text-white') : 'bg-stone-100 text-stone-700 dark:bg-stone-700 dark:text-amber-100'}`}
            >
              {t === 'expense' ? 'Pengeluaran' : 'Pemasukan'}
            </button>
          ))}
          {hasFinance && (
            <button type='button' onClick={clearFinance} className='ml-auto rounded-xl px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'>
              Hapus keuangan
            </button>
          )}
        </div>
        <div className='mt-3 grid grid-cols-2 gap-2'>
          <label className='col-span-2 block'>
            <span className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400'>Nama transaksi</span>
            <input
              value={finance?.title ?? ''}
              onChange={(e) => patchFinance({ title: e.target.value })}
              list='finance-titles'
              placeholder={finance?.type === 'income' ? 'mis. Terima gaji, Bonus' : 'mis. Beli obat, Bayar hutang'}
              className='w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-900 dark:text-amber-50'
            />
            <datalist id='finance-titles'>
              {['Beli obat', 'Bayar hutang', 'Terima gaji', 'Beli makan', 'Bayar listrik', 'Bayar internet', 'Bensin', 'Parkir', 'Belanja bulanan', 'Transfer keluar'].map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label className='block'>
            <span className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400'>Jumlah (Rp)</span>
            <input
              value={finance?.amount ? finance.amount.toLocaleString('id-ID') : ''}
              inputMode='numeric'
              onChange={(e) => setAmount(e.target.value)}
              placeholder='0'
              className='w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-900 dark:text-amber-50'
            />
          </label>
          <label className='block'>
            <span className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400'>Tanggal</span>
            <input
              type='date'
              value={finance?.date || todayKey()}
              onChange={(e) => patchFinance({ date: e.target.value })}
              className='w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-900 dark:text-amber-50'
            />
          </label>
          <label className='block'>
            <span className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400'>Kategori</span>
            <input
              value={finance?.category ?? ''}
              onChange={(e) => patchFinance({ category: e.target.value })}
              list='finance-categories'
              placeholder='mis. Makanan'
              className='w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-900 dark:text-amber-50'
            />
            <datalist id='finance-categories'>
              {['Makanan', 'Transport', 'Belanja', 'Tagihan', 'Kesehatan', 'Hiburan', 'Gaji', 'Lainnya'].map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label className='block'>
            <span className='mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400'>Toko / sumber</span>
            <input
              value={finance?.merchant ?? ''}
              onChange={(e) => patchFinance({ merchant: e.target.value })}
              placeholder='mis. Indomaret'
              className='w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-stone-700 dark:bg-stone-900 dark:text-amber-50'
            />
          </label>
        </div>
        {finance && finance.amount > 0 && (
          <p className={`mt-2 text-sm font-semibold ${finance.type === 'expense' ? 'text-red-600 dark:text-red-300' : 'text-emerald-600 dark:text-emerald-300'}`}>
            {finance.type === 'expense' ? 'Pengeluaran' : 'Pemasukan'}: {formatRupiah(finance.amount)}
          </p>
        )}
      </section>

      <section className='rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-stone-800'>
        <button
          type='button'
          onClick={() => setProofOpen((o) => !o)}
          aria-expanded={proofOpen}
          className='flex w-full items-center gap-2 text-left font-semibold text-stone-900 dark:text-amber-50'
        >
          <CreditCard className='h-5 w-5 text-indigo-500' /> Bukti bayar
          {attachments.length > 0 && (
            <span className='rounded-full bg-indigo-500 px-1.5 text-[11px] text-white'>{attachments.length}</span>
          )}
          <ChevronDown className={`ml-auto h-4 w-4 text-stone-400 transition ${proofOpen ? 'rotate-180' : ''}`} />
        </button>

        {proofOpen && (
          <div className='mt-3'>
            {error && <p className='mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200'>{error}</p>}
            <div className='flex flex-wrap gap-2'>
              <button type='button' disabled={busy} onClick={() => cameraRef.current?.click()} className='inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50'>
                <Camera className='h-4 w-4' /> Foto atau scan
              </button>
              <button type='button' disabled={busy} onClick={() => galleryRef.current?.click()} className='inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-stone-600 dark:text-amber-100 dark:hover:bg-stone-700'>
                <ImageIcon className='h-4 w-4' /> Pilih dari galeri / media
              </button>
            </div>
            <p className='mt-2 text-xs text-stone-400'>
              Setelah foto ditambahkan, teks nota dibaca di perangkat ini untuk mengisi Pengeluaran/Pemasukan, tanggal, dan toko. Pembacaan pertama butuh internet untuk mengunduh mesin baca; hasilnya tetap bisa diperiksa dan diubah manual.
            </p>
            <input ref={cameraRef} type='file' accept='image/*' capture='environment' className='hidden' onChange={(e) => { void addFiles(e.target.files); e.target.value = '' }} />
            <input ref={galleryRef} type='file' accept='image/*' multiple className='hidden' onChange={(e) => { void addFiles(e.target.files); e.target.value = '' }} />

            {scanMsg && (
              <p className='mt-3 rounded-xl bg-indigo-50 px-3 py-2 text-sm text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200' role='status'>
                {scanMsg}
                {scanningId && progress > 0 ? ` ${progress}%` : ''}
              </p>
            )}

            {attachments.length === 0 ? (
              <p className='mt-4 text-sm text-stone-400'>Belum ada bukti bayar. Bukti bayar disimpan di perangkat ini dan ikut diekspor ke JSON.</p>
            ) : (
              <div className='mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3'>
                {attachments.map((a) => (
                  <figure key={a.id} className='overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700'>
                    <img src={a.dataUrl} alt={a.name} className='h-32 w-full object-cover' />
                    <figcaption className='p-2'>
                      <p className='flex items-center gap-1 text-xs font-medium text-stone-700 dark:text-amber-100'>
                        <CreditCard className='h-3.5 w-3.5' /> Bukti bayar
                      </p>
                      <p className='mt-0.5 truncate text-xs text-stone-400'>{a.name} · {formatBytes(a.size)}</p>
                      <div className='mt-1 flex flex-wrap gap-1'>
                        <button
                          type='button'
                          disabled={scanningId === a.id}
                          onClick={() => { void scanAttachment(a, finance) }}
                          className='inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-indigo-600 hover:bg-indigo-50 disabled:opacity-50 dark:hover:bg-indigo-950/40'
                        >
                          {scanningId === a.id ? <Loader2 className='h-3.5 w-3.5 animate-spin' /> : <ScanLine className='h-3.5 w-3.5' />}
                          Baca nota
                        </button>
                        <button type='button' onClick={() => remove(a.id)} className='inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'>
                          <Trash2 className='h-3.5 w-3.5' /> Hapus
                        </button>
                      </div>
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
            {busy && <p className='mt-2 text-sm text-stone-500'>Memproses bukti bayar…</p>}
          </div>
        )}
      </section>
    </div>
  )
}
