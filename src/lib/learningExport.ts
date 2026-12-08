import type { DictionaryEntry, LearningCollection, Note } from '../types'

export function isAiChatNote(note: Note): boolean {
  const head = note.text.trimStart().slice(0, 40).toLowerCase()
  return head.startsWith('ai study chat') || head.startsWith('ai explanation')
}

export function buildLearningMarkdown(options: {
  bookTitle: string
  collection: LearningCollection
  notes: Note[]
  dictionary: DictionaryEntry[]
}): string {
  const { bookTitle, collection, notes, dictionary } = options
  const noteMap = new Map(notes.map((n) => [n.id, n]))
  const dictMap = new Map(dictionary.map((d) => [d.id, d]))

  const lines: string[] = [
    `# ${collection.title}`,
    '',
    `Book: ${bookTitle}`,
    `Collected: ${new Date(collection.createdAt).toLocaleString()}`,
    '',
    '## What I learned from this chapter',
    '',
  ]

  const selectedNotes = collection.noteIds
    .map((id) => noteMap.get(id))
    .filter((n): n is Note => Boolean(n))

  const regularNotes = selectedNotes.filter((n) => !isAiChatNote(n))
  const aiNotes = selectedNotes.filter((n) => isAiChatNote(n))
  const words = collection.dictionaryIds
    .map((id) => dictMap.get(id))
    .filter((d): d is DictionaryEntry => Boolean(d))

  if (regularNotes.length) {
    lines.push('### Notes', '')
    regularNotes.forEach((note, i) => {
      lines.push(`${i + 1}. ${note.text.trim()}`, '')
    })
  }

  if (words.length) {
    lines.push('### Dictionary', '')
    words.forEach((entry) => {
      lines.push(`- **${entry.word}** (${entry.language || '—'})`)
      if (entry.definition.trim()) lines.push(`  - ${entry.definition.trim()}`)
      lines.push('')
    })
  }

  if (aiNotes.length) {
    lines.push('### AI study chats', '')
    aiNotes.forEach((note, i) => {
      lines.push(`#### Chat ${i + 1}`, '', note.text.trim(), '')
    })
  }

  return `${lines.join('\n').trim()}\n`
}

export function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
