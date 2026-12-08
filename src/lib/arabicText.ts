const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/

export function containsArabic(text: string): boolean {
  return ARABIC_RE.test(text)
}

/**
 * Arabic PDF text-layer strings are often wrong (bad ToUnicode) even when the
 * painted page looks correct. Prefer OCR for any Arabic PDF selection.
 */
export function selectionNeedsPdfOcr(text: string): boolean {
  return Boolean(text.trim()) && containsArabic(text)
}

/** Existing notes saved from a broken text layer — worth re-reading from the page. */
export function looksLikeBrokenPdfArabic(text: string): boolean {
  if (!containsArabic(text)) return false
  const arabicChars = [...text].filter((ch) => ARABIC_RE.test(ch))
  if (arabicChars.length < 6) return false
  const tatweel = (text.match(/\u0640/g) || []).length
  const spaces = (text.match(/\s+/g) || []).length
  // Garbled ToUnicode often packs letters with few spaces and many tatweels.
  if (tatweel >= 1 && spaces < arabicChars.length / 10) return true
  // Or mixes Arabic with ASCII hyphens between letter clusters.
  if ((text.match(/[\u0600-\u06FF]-[\u0600-\u06FF]/g) || []).length >= 2) return true
  return false
}
