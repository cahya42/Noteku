export const PARA_SPACING_MIN = 0.4
export const PARA_SPACING_MAX = 2.4
export const PARA_SPACING_STEP = 0.2
export const PARA_SPACING_DEFAULT = 1

/** Batasi nilai spasi paragraf ke rentang yang aman. Nilai kosong = 1 (normal). */
export function clampParagraphSpacing(value: unknown): number {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return PARA_SPACING_DEFAULT
  const clamped = Math.min(PARA_SPACING_MAX, Math.max(PARA_SPACING_MIN, n))
  return Math.round(clamped * 100) / 100
}
