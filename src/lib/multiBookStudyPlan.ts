import { nanoid } from 'nanoid'
import type {
  MilestoneStatus,
  MultiBookMilestone,
  MultiBookPageRange,
  MultiBookStudyPlan,
  ReaderSettings,
} from '../types'
import { chatWithLocalLlm } from './llm'

export interface PlanBookInput {
  id: string
  title: string
  shelfColor: string
  /** Full book page count (for clamping UI) */
  pageCount: number
  /** Inclusive start page included in this plan */
  pageFrom: number
  /** Inclusive end page included in this plan */
  pageTo: number
}

export function normalizeBookRange(input: {
  pageCount: number
  pageFrom?: number
  pageTo?: number
}): { pageFrom: number; pageTo: number; span: number } {
  const max = Math.max(1, input.pageCount || 1)
  let from = Math.max(1, Math.round(input.pageFrom ?? 1))
  let to = Math.max(1, Math.round(input.pageTo ?? max))
  from = Math.min(from, max)
  to = Math.min(to, max)
  if (to < from) {
    const tmp = from
    from = to
    to = tmp
  }
  return { pageFrom: from, pageTo: to, span: to - from + 1 }
}

export function multiBookPlanProgress(plan: MultiBookStudyPlan | null | undefined): {
  done: number
  total: number
  ratio: number
} {
  const total = plan?.milestones.length ?? 0
  const done = plan?.milestones.filter((m) => m.status === 'done').length ?? 0
  return { done, total, ratio: total ? done / total : 0 }
}

/** Group milestones under each day for day-first UI. */
export function groupMilestonesByDay(milestones: MultiBookMilestone[]): {
  day: number
  items: MultiBookMilestone[]
  doneCount: number
  status: MilestoneStatus
}[] {
  const map = new Map<number, MultiBookMilestone[]>()
  for (const m of milestones) {
    const list = map.get(m.day) ?? []
    list.push(m)
    map.set(m.day, list)
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, items]) => {
      const doneCount = items.filter((i) => i.status === 'done').length
      const status: MilestoneStatus =
        doneCount === items.length ? 'done' : items.some((i) => i.status === 'doing') ? 'doing' : 'todo'
      return { day, items, doneCount, status }
    })
}

function toRanges(books: PlanBookInput[]): MultiBookPageRange[] {
  return books.map((b) => {
    const range = normalizeBookRange(b)
    return { bookId: b.id, pageFrom: range.pageFrom, pageTo: range.pageTo }
  })
}

/**
 * Each day gets a slice of the selected page window from every book (parallel),
 * instead of finishing one book before starting the next.
 */
export function buildSimpleMultiBookPlan(options: {
  books: PlanBookInput[]
  totalDays: number
  title?: string
}): MultiBookStudyPlan {
  const days = Math.max(1, Math.min(365, Math.round(options.totalDays)))
  const books = options.books
    .map((b) => {
      const range = normalizeBookRange(b)
      return { ...b, pageFrom: range.pageFrom, pageTo: range.pageTo, span: range.span }
    })
    .filter((b) => b.span > 0)

  if (!books.length) {
    throw new Error('Select at least one book with a valid page range (From–To)')
  }

  const totalPages = books.reduce((sum, b) => sum + b.span, 0)
  const now = Date.now()
  const milestones: MultiBookMilestone[] = []

  // Track next absolute page to assign within each book's window
  const nextPage = new Map(books.map((b) => [b.id, b.pageFrom]))

  for (let day = 1; day <= days; day++) {
    for (const book of books) {
      const cursor = nextPage.get(book.id)!
      const pagesLeft = book.pageTo - cursor + 1
      if (pagesLeft <= 0) continue

      const daysLeftForBook = days - day + 1
      const take = Math.max(1, Math.ceil(pagesLeft / daysLeftForBook))
      const pageStart = cursor
      const pageEnd = Math.min(book.pageTo, pageStart + take - 1)
      nextPage.set(book.id, pageEnd + 1)

      const pageCount = pageEnd - pageStart + 1
      milestones.push({
        id: nanoid(),
        day,
        bookId: book.id,
        bookTitle: book.title,
        shelfColor: book.shelfColor,
        title: `“${book.title}”`,
        description: `Day ${day}: read ${pageCount} page${pageCount === 1 ? '' : 's'} (${pageStart}–${pageEnd}) in “${book.title}”.`,
        status: day === 1 ? 'doing' : 'todo',
        targetLabel: `Pages ${pageStart}–${pageEnd}`,
        pageStart,
        pageEnd,
      })
    }
  }

  // Attach leftover pages in the window to the last day for that book
  for (const book of books) {
    let start = nextPage.get(book.id)!
    if (start > book.pageTo) continue
    const lastDay = milestones.filter((m) => m.bookId === book.id).at(-1)
    if (lastDay?.pageEnd) {
      lastDay.pageEnd = book.pageTo
      lastDay.targetLabel = `Pages ${lastDay.pageStart}–${lastDay.pageEnd}`
      const count = lastDay.pageEnd - (lastDay.pageStart ?? start) + 1
      lastDay.description = `Day ${lastDay.day}: read ${count} pages (${lastDay.pageStart}–${lastDay.pageEnd}) in “${book.title}”.`
    } else {
      milestones.push({
        id: nanoid(),
        day: days,
        bookId: book.id,
        bookTitle: book.title,
        shelfColor: book.shelfColor,
        title: `“${book.title}”`,
        description: `Day ${days}: read pages ${start}–${book.pageTo} in “${book.title}”.`,
        status: 'todo',
        targetLabel: `Pages ${start}–${book.pageTo}`,
        pageStart: start,
        pageEnd: book.pageTo,
      })
    }
  }

  milestones.sort((a, b) => a.day - b.day || a.bookTitle.localeCompare(b.bookTitle))

  const title =
    options.title ||
    (days === 7
      ? '1-week library plan'
      : days === 30
        ? '1-month library plan'
        : `${days}-day library plan`)

  return {
    id: nanoid(),
    title,
    totalDays: days,
    bookIds: books.map((b) => b.id),
    bookRanges: toRanges(books),
    createdAt: now,
    updatedAt: now,
    source: 'simple',
    summary: `${books.length} books · ${totalPages} planned pages · ${days} days (mixed daily)`,
    milestones,
  }
}

export async function buildLlmMultiBookPlan(options: {
  books: PlanBookInput[]
  totalDays: number
  title?: string
  focus?: string
  settings: ReaderSettings
  signal?: AbortSignal
}): Promise<MultiBookStudyPlan> {
  const days = Math.max(1, Math.min(365, Math.round(options.totalDays)))
  if (!options.settings.llmModel.trim()) {
    throw new Error('Choose a local LLM model in AI settings first')
  }

  const books = options.books
    .map((b) => {
      const range = normalizeBookRange(b)
      return { ...b, pageFrom: range.pageFrom, pageTo: range.pageTo, span: range.span }
    })
    .filter((b) => b.span > 0)

  if (!books.length) throw new Error('Select at least one book with a valid page range (From–To)')

  const catalog = books
    .map(
      (b) =>
        `- id:${b.id} | "${b.title}" | plan ONLY pages ${b.pageFrom}–${b.pageTo} (${b.span} pages; full book has ${b.pageCount})`,
    )
    .join('\n')

  const messages = [
    {
      role: 'system' as const,
      content:
        'You are a study coach planning reading across several books in parallel. Reply with ONLY valid JSON.',
    },
    {
      role: 'user' as const,
      content: `Create a ${days}-day study plan across these books:
${catalog}

${options.focus?.trim() ? `Focus: ${options.focus.trim()}` : ''}

Return JSON:
{
  "summary": "short summary",
  "milestones": [
    {
      "day": 1,
      "bookId": "exact id from list",
      "title": "short title",
      "description": "what to do",
      "pageStart": 1,
      "pageEnd": 10
    }
  ]
}

Critical rules:
- Plan is DAY-FIRST: for each day 1..${days}, include reading from EVERY selected book (multiple milestones can share the same day number).
- Do NOT finish one book before starting the others. Progress all books in parallel across the days.
- For each book, ONLY schedule pages inside that book's given From–To window. Never go outside those bounds.
- Split each book's selected window across the ${days} days.
- Use only the given bookIds
- Keep pageStart/pageEnd contiguous per book within its window (no gaps/overlaps outside the window)
- Expect roughly ${days * books.length} milestones (about one per book per day)
- Spread workload realistically so each day is doable`,
    },
  ]

  const reply = await chatWithLocalLlm({
    baseUrl: options.settings.llmBaseUrl,
    model: options.settings.llmModel,
    provider: options.settings.llmProvider,
    messages,
    signal: options.signal,
  })

  let parsed: {
    summary?: string
    milestones?: Array<{
      day?: number
      bookId?: string
      title?: string
      description?: string
      pageStart?: number
      pageEnd?: number
    }>
  }
  try {
    const fenced = reply.match(/```(?:json)?\s*([\s\S]*?)```/i)
    const raw = (fenced?.[1] ?? reply).trim()
    const start = raw.indexOf('{')
    const end = raw.lastIndexOf('}')
    parsed = JSON.parse(start >= 0 ? raw.slice(start, end + 1) : raw)
  } catch {
    return buildSimpleMultiBookPlan(options)
  }

  const byId = new Map(books.map((b) => [b.id, b]))
  const milestones: MultiBookMilestone[] = []
  for (const item of parsed.milestones ?? []) {
    const book = item.bookId ? byId.get(item.bookId) : undefined
    if (!book) continue
    const day = Math.max(1, Math.min(days, Number(item.day) || 1))
    const pageStart = Math.max(book.pageFrom, Number(item.pageStart) || book.pageFrom)
    const pageEnd = Math.min(
      book.pageTo,
      Math.max(pageStart, Number(item.pageEnd) || pageStart),
    )
    milestones.push({
      id: nanoid(),
      day,
      bookId: book.id,
      bookTitle: book.title,
      shelfColor: book.shelfColor,
      title: (item.title || `“${book.title}”`).trim().slice(0, 100),
      description: (
        item.description || `Day ${day}: read pages ${pageStart}–${pageEnd} in “${book.title}”.`
      )
        .trim()
        .slice(0, 500),
      status: day === 1 ? 'doing' : 'todo',
      targetLabel: `Pages ${pageStart}–${pageEnd}`,
      pageStart,
      pageEnd,
    })
  }

  if (!milestones.length) {
    return buildSimpleMultiBookPlan(options)
  }

  milestones.sort((a, b) => a.day - b.day || a.bookTitle.localeCompare(b.bookTitle))

  const now = Date.now()
  const totalPages = books.reduce((sum, b) => sum + b.span, 0)
  return {
    id: nanoid(),
    title:
      options.title ||
      (days === 7
        ? '1-week library plan'
        : days === 30
          ? '1-month library plan'
          : `${days}-day library plan`),
    totalDays: days,
    bookIds: books.map((b) => b.id),
    bookRanges: toRanges(books),
    createdAt: now,
    updatedAt: now,
    source: 'llm',
    summary:
      parsed.summary?.trim() ||
      `${books.length} books · ${totalPages} planned pages · ${days} days (mixed daily)`,
    milestones,
  }
}

export function setMultiMilestoneStatus(
  plan: MultiBookStudyPlan,
  milestoneId: string,
  status: MilestoneStatus,
): MultiBookStudyPlan {
  const now = Date.now()
  return {
    ...plan,
    updatedAt: now,
    milestones: plan.milestones.map((m) =>
      m.id === milestoneId
        ? { ...m, status, completedAt: status === 'done' ? now : undefined }
        : m,
    ),
  }
}

export function setDayStatus(
  plan: MultiBookStudyPlan,
  day: number,
  status: MilestoneStatus,
): MultiBookStudyPlan {
  const now = Date.now()
  return {
    ...plan,
    updatedAt: now,
    milestones: plan.milestones.map((m) =>
      m.day === day
        ? { ...m, status, completedAt: status === 'done' ? now : undefined }
        : m,
    ),
  }
}
