import { useRef, useState } from 'react'
import { nativePauseRecording, nativeResumeRecording, nativeStartRecording, nativeStopRecording } from '../lib/nativeAudio'
import { newId } from '../lib/db'
import type { Attachment } from '../types'

function makeAudioAttachment(dataUrl: string, mime: string, size: number, ext: string): Attachment {
  return {
    id: newId(),
    name: `rekaman-${new Date().toLocaleTimeString('id-ID')}.${ext}`,
    kind: 'audio',
    dataUrl,
    mime,
    size,
    createdAt: Date.now(),
  }
}

const isNativePlatform = () => (window as any).Capacitor?.isNativePlatform?.() === true

/**
 * Perekam suara untuk beranda. Pakai plugin native di Android, MediaRecorder di web.
 */
export function useVoiceRecorder() {
  const [recording, setRecording] = useState(false)
  const [paused, setPaused] = useState(false)
  const [busy, setBusy] = useState(false)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const stopResolveRef = useRef<((a: Attachment | null) => void) | null>(null)

  const start = async () => {
    if (busy || recording) return
    setBusy(true)
    try {
      if (isNativePlatform()) {
        await nativeStartRecording()
      } else {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported_media')
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        const mr = new MediaRecorder(stream)
        chunksRef.current = []
        mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data) }
        mr.onstop = () => {
          stream.getTracks().forEach((t) => t.stop())
          const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' })
          const reader = new FileReader()
          reader.onload = () => {
            const dataUrl = String(reader.result || '')
            stopResolveRef.current?.(dataUrl ? makeAudioAttachment(dataUrl, blob.type || 'audio/webm', blob.size, 'webm') : null)
            stopResolveRef.current = null
          }
          reader.onerror = () => {
            stopResolveRef.current?.(null)
            stopResolveRef.current = null
          }
          reader.readAsDataURL(blob)
        }
        mr.start()
        recorderRef.current = mr
      }
      setPaused(false)
      setRecording(true)
    } finally {
      setBusy(false)
    }
  }

  const stop = async (): Promise<Attachment | null> => {
    if (busy || !recording) return null
    setBusy(true)
    try {
      setRecording(false)
      setPaused(false)
      if (isNativePlatform()) {
        const res = await nativeStopRecording()
        return makeAudioAttachment(res.dataUrl, res.mime || 'audio/mp4', res.size, 'm4a')
      }
      const mr = recorderRef.current
      recorderRef.current = null
      if (!mr) return null
      return await new Promise<Attachment | null>((resolve) => {
        stopResolveRef.current = resolve
        mr.stop()
      })
    } finally {
      setBusy(false)
    }
  }

  const pause = async () => {
    if (!recording || paused) return
    if (isNativePlatform()) await nativePauseRecording()
    else recorderRef.current?.pause()
    setPaused(true)
  }

  const resume = async () => {
    if (!recording || !paused) return
    if (isNativePlatform()) await nativeResumeRecording()
    else recorderRef.current?.resume()
    setPaused(false)
  }

  return { recording, paused, busy, start, stop, pause, resume }
}
