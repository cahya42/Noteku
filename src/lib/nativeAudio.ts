import { Capacitor } from '@capacitor/core'
import { registerPlugin } from '@capacitor/core'

interface NativeAudioPlugin {
  start(): Promise<void>
  stop(): Promise<{ dataUrl: string; mime: string; size: number }>
  pause(): Promise<void>
  resume(): Promise<void>
  isRecording(): Promise<{ recording: boolean }>
}

const NativeAudio = registerPlugin<NativeAudioPlugin>('NativeAudio')

export function isNativeAudio(): boolean {
  return Capacitor.isNativePlatform()
}

export async function nativeStartRecording(): Promise<void> {
  await NativeAudio.start()
}

export async function nativeStopRecording(): Promise<{ dataUrl: string; mime: string; size: number }> {
  return await NativeAudio.stop()
}

export async function nativePauseRecording(): Promise<void> {
  await NativeAudio.pause()
}

export async function nativeResumeRecording(): Promise<void> {
  await NativeAudio.resume()
}
