import { Capacitor } from '@capacitor/core'
import { registerPlugin } from '@capacitor/core'

interface AlarmSoundPlugin {
  schedule(options: { id: string; at: number; mode: string }): Promise<{ exact: boolean }>
  cancel(options: { id: string }): Promise<void>
  stop(): Promise<void>
  canScheduleExact(): Promise<{ exact: boolean }>
  requestExactAlarm(): Promise<void>
}

const AlarmSound = registerPlugin<AlarmSoundPlugin>('AlarmSound')

export function isNativeAlarmSound(): boolean {
  return Capacitor.isNativePlatform()
}

export async function scheduleAlarmSound(id: string, at: number, mode: 'short' | 'untilDismissed'): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  try {
    await AlarmSound.schedule({ id, at, mode })
  } catch (e) {
    console.error('Gagal menjadwalkan bunyi alarm', e)
  }
}

export async function cancelAlarmSound(id: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  try {
    await AlarmSound.cancel({ id })
  } catch (e) {
    console.error('Gagal membatalkan bunyi alarm', e)
  }
}

export async function stopAlarmSound(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  try {
    await AlarmSound.stop()
  } catch (e) {
    console.error('Gagal menghentikan bunyi alarm', e)
  }
}

export async function canScheduleExactAlarm(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true
  try {
    const r = await AlarmSound.canScheduleExact()
    return !!r.exact
  } catch {
    return false
  }
}

export async function requestExactAlarmPermission(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  try {
    await AlarmSound.requestExactAlarm()
  } catch (e) {
    console.error('Gagal membuka pengaturan alarm tepat', e)
  }
}
