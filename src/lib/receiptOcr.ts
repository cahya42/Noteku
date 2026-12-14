import type { FinanceType } from '../types'

export interface ReceiptScan {
  text: string
  amount?: number
  date?: string
  merchant?: string
  typeHint?: FinanceType
}

function parseAmountToken(raw: string): number | undefined {
  const cleaned = raw
    .replace(/rp/gi, '')
    .replace(/\s/g, '')
    .replace(/[^0-9.,]/g, '')
  if (!cleaned || !/\d/.test(cleaned)) return undefined
  let value: number
  if (/^\d{1,3}([.,]\d{3})+$/.test(cleaned)) {
    value = Number(cleaned.replace(/[.,]/g, ''))
  } else if (/,\d{2}$/.test(cleaned)) {
    value = Number(cleaned.replace(/\./g, '').replace(',', '.'))
  } else {
    value = Number(cleaned.replace(/,/g, ''))
  }
  if (!Number.isFinite(value) || value < 100) return undefined
  return Math.round(value)
}

function amountsInLine(line: string): number[] {
  const found: number[] = []
  const matches = line.match(/rp\.?\s*[\d.,]+|[\d][\d.,]*\d|[\d]/gi) ?? []
  for (const m of matches) {
    const v = parseAmountToken(m)
    if (v !== undefined) found.push(v)
  }
  return found
}

function extractAmount(lines: string[]): number | undefined {
  const keywords = /(total|jumlah\s*bayar|grand\s*total|to\s*pay|payable|dibayar|bayar|amount)/i
  for (let i = lines.length - 1; i >= 0; i--) {
    if (keywords.test(lines[i])) {
      const amounts = amountsInLine(lines[i])
      if (amounts.length) return amounts[amounts.length - 1]
    }
  }
  const all: number[] = []
  for (const line of lines) all.push(...amountsInLine(line))
  const plausible = all.filter((v) => v >= 1000)
  if (!plausible.length) return all[all.length - 1]
  return Math.max(...plausible)
}

function extractDate(text: string): string | undefined {
  const patterns: RegExp[] = [
    /\b(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/,
    /\b(0?[1-9]|[12]\d|3[01])[-/. ](0?[1-9]|1[0-2])[-/. ](20\d{2})\b/,
    /\b(0?[1-9]|[12]\d|3[01])\s+(jan|feb|mar|apr|mei|jun|jul|agu|sep|okt|nov|des)[a-z]*\.?\s+(20\d{2})\b/i,
  ]
  const months: Record<string, number> = {
    jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, jun: 6, jul: 7, agu: 8, sep: 9, okt: 10, nov: 11, des: 12,
  }
  for (const p of patterns) {
    const m = text.match(p)
    if (!m) continue
    let y = 0, mo = 0, d = 0
    if (m[3] && /^[a-z]+$/i.test(m[2])) {
      d = Number(m[1]); mo = months[m[2].toLowerCase().slice(0, 3)] ?? 0; y = Number(m[3])
    } else if (m[1].length === 4) {
      y = Number(m[1]); mo = Number(m[2]); d = Number(m[3])
    } else {
      d = Number(m[1]); mo = Number(m[2]); y = Number(m[3])
    }
    if (y >= 2000 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    }
  }
  return undefined
}

function extractMerchant(lines: string[]): string | undefined {
  const bad = /(total|tanggal|date|invoice|nota|receipt|tunai|kembalian|change|cash|telp|tel\.|phone|www\.|http|@|jl\.|jalan|no\.|nomor)/i
  for (const line of lines.slice(0, 6)) {
    const t = line.trim().replace(/\s+/g, ' ')
    if (t.length < 3 || t.length > 48) continue
    if (bad.test(t)) continue
    const letters = (t.match(/[a-z]/gi) ?? []).length
    if (letters < 3) continue
    if (/^\d[\d\s.,/-]*$/.test(t)) continue
    return t.replace(/[^\p{L}\p{N} .,&'()-]/gu, '').trim().slice(0, 48)
  }
  return undefined
}

export function parseReceiptText(text: string): ReceiptScan {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const lower = text.toLowerCase()
  const typeHint: FinanceType | undefined = /(gaji|pendapatan|pemasukan|transfer\s*masuk|diterima\s*dari|salary|income)/.test(lower)
    ? 'income'
    : undefined
  return {
    text,
    amount: extractAmount(lines),
    date: extractDate(text),
    merchant: extractMerchant(lines),
    typeHint,
  }
}

export async function recognizeReceipt(dataUrl: string, onProgress?: (p: number) => void): Promise<ReceiptScan> {
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker(['ind', 'eng'], 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.(Math.round(m.progress * 100))
    },
  })
  try {
    const { data } = await worker.recognize(dataUrl)
    return parseReceiptText(data.text ?? '')
  } finally {
    await worker.terminate()
  }
}
