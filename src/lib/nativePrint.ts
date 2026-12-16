import { Capacitor } from '@capacitor/core'
import { registerPlugin } from '@capacitor/core'

interface NativePrintPlugin {
  printHtml(options: { html: string; title: string }): Promise<{ ok: boolean }>
}

const NativePrint = registerPlugin<NativePrintPlugin>('NativePrint')

export function isNativePrint(): boolean {
  return Capacitor.isNativePlatform()
}

export async function nativePrintHtml(html: string, title: string): Promise<void> {
  await NativePrint.printHtml({ html, title })
}
