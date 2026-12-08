import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { VoiceGender } from '../types'

function scoreVoice(voice: SpeechSynthesisVoice, lang: string, gender: VoiceGender) {
  let score = 0
  const name = voice.name.toLowerCase()
  const voiceLang = voice.lang.toLowerCase()
  const target = lang.toLowerCase()
  const langBase = target.split('-')[0]

  if (voiceLang === target) score += 50
  else if (voiceLang.startsWith(langBase)) score += 35
  else if (voiceLang.split('-')[0] === langBase) score += 25
  else score -= 40

  // Prefer natural / neural / premium voices over robotic defaults
  const qualityHints = [
    'premium',
    'enhanced',
    'natural',
    'neural',
    'online',
    'google',
    'microsoft',
    'siri',
    'superstar',
    'eloquence',
  ]
  if (qualityHints.some((h) => name.includes(h))) score += 45
  if (name.includes('compact')) score -= 25
  if (name.includes('legacy')) score -= 20

  const femaleHints = [
    'female',
    'woman',
    'girl',
    'zira',
    'samantha',
    'victoria',
    'karen',
    'moira',
    'tessa',
    'fiona',
    'veena',
    'linda',
    'heami',
    'noura',
    'laila',
    'salma',
    'sara',
    'allison',
    'ava',
    'susan',
    'kathy',
    'karen',
    'mei-jia',
    'ting-ting',
  ]
  const maleHints = [
    'male',
    'man',
    'boy',
    'david',
    'mark',
    'daniel',
    'thomas',
    'fred',
    'ravi',
    'alex',
    'tom',
    'reed',
    'majid',
    'hamed',
    'aaron',
    'nathan',
    'lee',
    'jorge',
    'diego',
  ]

  if (gender === 'female') {
    if (femaleHints.some((h) => name.includes(h))) score += 28
    if (maleHints.some((h) => name.includes(h))) score -= 35
  } else {
    if (maleHints.some((h) => name.includes(h))) score += 28
    if (femaleHints.some((h) => name.includes(h))) score -= 35
  }

  // Prefer remote neural voices when available; still keep strong local voices
  if (!voice.localService) score += 12
  else score += 4

  return score
}

function pickVoice(
  voices: SpeechSynthesisVoice[],
  lang: string,
  gender: VoiceGender,
  preferredURI?: string,
): SpeechSynthesisVoice | null {
  if (!voices.length) return null
  if (preferredURI) {
    const preferred = voices.find((v) => v.voiceURI === preferredURI)
    if (preferred) return preferred
  }
  const ranked = [...voices].sort(
    (a, b) => scoreVoice(b, lang, gender) - scoreVoice(a, lang, gender),
  )
  return ranked[0] ?? null
}

/** Split into speakable chunks so long docs stay smooth and reliable. */
function splitForSpeech(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return []
  if (normalized.length <= 220) return [normalized]

  const sentences = normalized.match(/[^.!?؟۔]+[.!?؟۔]+|[^.!?؟۔]+$/g) ?? [normalized]
  const chunks: string[] = []
  let buffer = ''

  for (const sentence of sentences) {
    const part = sentence.trim()
    if (!part) continue
    if ((buffer + ' ' + part).trim().length > 220) {
      if (buffer) chunks.push(buffer.trim())
      if (part.length > 220) {
        const words = part.split(' ')
        let wbuf = ''
        for (const w of words) {
          if ((wbuf + ' ' + w).trim().length > 200) {
            if (wbuf) chunks.push(wbuf.trim())
            wbuf = w
          } else {
            wbuf = `${wbuf} ${w}`.trim()
          }
        }
        buffer = wbuf
      } else {
        buffer = part
      }
    } else {
      buffer = `${buffer} ${part}`.trim()
    }
  }
  if (buffer) chunks.push(buffer.trim())
  return chunks
}

export function useSpeech(
  lang: string,
  gender: VoiceGender,
  rate: number,
  preferredVoiceURI?: string,
) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [speaking, setSpeaking] = useState(false)
  const lastTextRef = useRef('')
  const queueRef = useRef<string[]>([])
  const cancelledRef = useRef(false)
  const resumeTimerRef = useRef<number | null>(null)

  useEffect(() => {
    const load = () => setVoices(window.speechSynthesis.getVoices())
    load()
    window.speechSynthesis.addEventListener('voiceschanged', load)
    // Chrome sometimes populates voices asynchronously
    const t = window.setTimeout(load, 250)
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', load)
      window.clearTimeout(t)
    }
  }, [])

  const clearResumeHack = () => {
    if (resumeTimerRef.current != null) {
      window.clearInterval(resumeTimerRef.current)
      resumeTimerRef.current = null
    }
  }

  const stop = useCallback(() => {
    cancelledRef.current = true
    queueRef.current = []
    clearResumeHack()
    window.speechSynthesis.cancel()
    setSpeaking(false)
  }, [])

  const speakNext = useCallback(
    (targetLang: string) => {
      const next = queueRef.current.shift()
      if (!next) {
        clearResumeHack()
        setSpeaking(false)
        return
      }

      const utterance = new SpeechSynthesisUtterance(next)
      utterance.lang = targetLang
      // Slightly softer defaults sound less robotic
      utterance.rate = Math.min(2, Math.max(0.5, rate))
      utterance.pitch = gender === 'female' ? 1.05 : 0.95
      utterance.volume = 1

      const voice = pickVoice(voices, targetLang, gender, preferredVoiceURI)
      if (voice) {
        utterance.voice = voice
        utterance.lang = voice.lang || targetLang
      }

      utterance.onend = () => {
        if (cancelledRef.current) return
        speakNext(targetLang)
      }
      utterance.onerror = () => {
        if (cancelledRef.current) return
        speakNext(targetLang)
      }

      window.speechSynthesis.speak(utterance)
    },
    [voices, gender, rate, preferredVoiceURI],
  )

  const speak = useCallback(
    (text: string, options?: { lang?: string }) => {
      const trimmed = text.trim()
      if (!trimmed) return

      lastTextRef.current = trimmed
      cancelledRef.current = false
      window.speechSynthesis.cancel()
      clearResumeHack()

      const targetLang = options?.lang ?? lang
      queueRef.current = splitForSpeech(trimmed)
      setSpeaking(true)

      // Chrome bug: synthesis pauses after ~15s unless periodically resumed
      resumeTimerRef.current = window.setInterval(() => {
        if (window.speechSynthesis.speaking) {
          window.speechSynthesis.pause()
          window.speechSynthesis.resume()
        }
      }, 10000)

      // Small delay after cancel so Chrome actually starts the new utterance
      window.setTimeout(() => {
        if (!cancelledRef.current) speakNext(targetLang)
      }, 40)
    },
    [lang, speakNext],
  )

  const repeat = useCallback(() => {
    if (lastTextRef.current) speak(lastTextRef.current)
  }, [speak])

  const selectedVoice = pickVoice(voices, lang, gender, preferredVoiceURI)

  const voicesForLang = useMemo(() => {
    const base = lang.split('-')[0].toLowerCase()
    const matched = voices.filter((v) => v.lang.toLowerCase().startsWith(base))
    return (matched.length ? matched : voices).sort(
      (a, b) => scoreVoice(b, lang, gender) - scoreVoice(a, lang, gender),
    )
  }, [voices, lang, gender])

  useEffect(() => () => clearResumeHack(), [])

  return {
    speak,
    stop,
    repeat,
    speaking,
    lastText: lastTextRef.current,
    selectedVoiceName: selectedVoice?.name ?? 'System default',
    selectedVoiceURI: selectedVoice?.voiceURI ?? '',
    voices,
    voicesForLang,
  }
}
