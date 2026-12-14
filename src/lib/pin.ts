// PIN aplikasi opsional, lokal saja. Hash sinkron sederhana (cyrb53 berulang)
// dengan salt acak di localStorage. Bukan pengganti enkripsi data; hanya
// gerbang layar kunci di perangkat ini.
const HASH_KEY = 'noteku-pin-hash'
const SALT_KEY = 'noteku-pin-salt'
const ITERATIONS = 4096

function cyrb53(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822519) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489917)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822519) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489917)
  return (h2 >>> 0) * 4294967296 + (h1 >>> 0)
}

function hashPin(pin: string, salt: string): string {
  let value = `${salt}:${pin}`
  let out = ''
  for (let i = 0; i < ITERATIONS; i++) {
    const n = cyrb53(value, i)
    out = n.toString(16)
    value = `${out}:${salt}:${pin}`
  }
  return out.padStart(14, '0')
}

function randomSalt(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function getPinSalt(): string | null {
  try { return localStorage.getItem(SALT_KEY) } catch { return null }
}

export function getPinHash(): string | null {
  try { return localStorage.getItem(HASH_KEY) } catch { return null }
}

export function hasPin(): boolean {
  return Boolean(getPinHash() && getPinSalt())
}

export function setPin(pin: string): void {
  const salt = randomSalt()
  const hash = hashPin(pin, salt)
  try {
    localStorage.setItem(SALT_KEY, salt)
    localStorage.setItem(HASH_KEY, hash)
  } catch { /* penyimpanan penuh/diblokir: PIN tidak disimpan */ }
}

export function verifyPin(pin: string): boolean {
  const salt = getPinSalt()
  const stored = getPinHash()
  if (!salt || !stored || !pin) return false
  return hashPin(pin, salt) === stored
}
