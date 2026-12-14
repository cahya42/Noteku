import type { Attachment, AttachmentKind } from '../types'
import { newId } from './db'

const MAX_DIM = 1600
const JPEG_QUALITY = 0.82

export async function fileToAttachment(file: File, kind: AttachmentKind): Promise<Attachment> {
  const dataUrl = await fileToDataUrl(file)
  return {
    id: newId(),
    name: file.name || 'foto.jpg',
    kind,
    dataUrl,
    mime: 'image/jpeg',
    size: dataUrl.length,
    createdAt: Date.now(),
  }
}

export async function fileToDataUrl(file: File): Promise<string> {
  return compressImage(file)
}

async function compressImage(file: File): Promise<string> {
  const bitmapUrl = URL.createObjectURL(file)
  try {
    const img = await loadImage(bitmapUrl)
    const scale = Math.min(1, MAX_DIM / Math.max(img.naturalWidth, img.naturalHeight, 1))
    const width = Math.max(1, Math.round(img.naturalWidth * scale))
    const height = Math.max(1, Math.round(img.naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const view = canvas.getContext('2d')
    if (!view) throw new Error('Gagal membaca gambar.')
    view.fillStyle = '#ffffff'
    view.fillRect(0, 0, width, height)
    view.drawImage(img, 0, 0, width, height)
    const out = canvas.toDataURL('image/jpeg', JPEG_QUALITY)
    if (out.length < 10) throw new Error('Gambar terlalu kecil.')
    return out
  } finally {
    URL.revokeObjectURL(bitmapUrl)
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('File bukan gambar yang valid.'))
    img.src = src
  })
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function todayKey(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function formatRupiah(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value)
}
