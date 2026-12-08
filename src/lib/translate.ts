export function detectSourceLang(text: string, fallback = 'en'): string {
  if (/[\u0600-\u06FF]/.test(text)) return 'ar'
  if (/[\u0400-\u04FF]/.test(text)) return 'ru'
  if (/[\u3040-\u30FF]/.test(text)) return 'ja'
  if (/[\u4E00-\u9FFF]/.test(text)) return 'zh'
  if (/[\u0900-\u097F]/.test(text)) return 'hi'
  return fallback
}

function parseGoogleTranslatePayload(data: unknown): string {
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error('Unexpected translation response')
  }
  const parts = data[0]
    .filter((chunk): chunk is unknown[] => Array.isArray(chunk))
    .map((chunk) => (typeof chunk[0] === 'string' ? chunk[0] : ''))
    .filter(Boolean)
  const text = parts.join('')
  if (!text) throw new Error('Empty translation')
  return text
}

async function translateWithGoogle(text: string, targetLang: string, sourceLang: string) {
  const url = new URL('https://translate.googleapis.com/translate_a/single')
  url.searchParams.set('client', 'gtx')
  url.searchParams.set('sl', sourceLang || 'auto')
  url.searchParams.set('tl', targetLang)
  url.searchParams.set('dt', 't')
  url.searchParams.set('q', text)

  const res = await fetch(url.toString())
  if (!res.ok) throw new Error(`Google translate failed (${res.status})`)
  const data: unknown = await res.json()
  return parseGoogleTranslatePayload(data)
}

async function translateWithMyMemory(text: string, targetLang: string, sourceLang: string) {
  // MyMemory does not accept "auto" — fall back to English if unknown
  const source = !sourceLang || sourceLang === 'auto' ? 'en' : sourceLang
  const url = new URL('https://api.mymemory.translated.net/get')
  url.searchParams.set('q', text.slice(0, 450))
  url.searchParams.set('langpair', `${source}|${targetLang}`)

  const res = await fetch(url.toString())
  if (!res.ok) throw new Error('MyMemory request failed')

  const data = (await res.json()) as {
    responseData?: { translatedText?: string }
    responseStatus?: number | string
    responseDetails?: string
  }

  const status = Number(data.responseStatus)
  const translated = data.responseData?.translatedText
  if (!translated || status !== 200) {
    throw new Error(data.responseDetails || 'MyMemory could not translate this text')
  }

  // Reject obvious error messages returned as "translations"
  if (/INVALID SOURCE LANGUAGE/i.test(translated)) {
    throw new Error(translated)
  }

  return translated
}

/** Split long text into chunks under ~450 chars at sentence boundaries. */
function chunkText(text: string, maxLen = 450): string[] {
  const cleaned = text.trim()
  if (cleaned.length <= maxLen) return [cleaned]

  const chunks: string[] = []
  let remaining = cleaned
  while (remaining.length > maxLen) {
    let cut = remaining.lastIndexOf('. ', maxLen)
    if (cut < maxLen * 0.4) cut = remaining.lastIndexOf(' ', maxLen)
    if (cut < maxLen * 0.4) cut = maxLen
    chunks.push(remaining.slice(0, cut + 1).trim())
    remaining = remaining.slice(cut + 1).trim()
  }
  if (remaining) chunks.push(remaining)
  return chunks
}

export async function translateText(
  text: string,
  targetLang: string,
  sourceLang = 'auto',
): Promise<string> {
  const chunks = chunkText(text)
  const translatedChunks: string[] = []

  for (const chunk of chunks) {
    try {
      translatedChunks.push(await translateWithGoogle(chunk, targetLang, sourceLang))
    } catch {
      translatedChunks.push(await translateWithMyMemory(chunk, targetLang, sourceLang))
    }
  }

  return translatedChunks.join(' ').trim()
}
