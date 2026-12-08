import type { MultiBookStudyPlan, StudyPlan } from '../types'

export interface MilestoneReadingProgress {
  day: number
  title: string
  bookTitle?: string
  pageStart: number
  pageEnd: number
  currentPage: number
  pagesInMilestone: number
  pagesDoneInMilestone: number
  ratio: number
  label: string
}

/** Detect which PDF page is centered in the reader (1-based). */
export function detectCurrentPdfPage(host: HTMLElement): number | null {
  const pages = host.querySelectorAll<HTMLElement>('.pdf-page[data-page-index]')
  if (!pages.length) return null

  const hostBox = host.getBoundingClientRect()
  const focusY = hostBox.top + hostBox.height * 0.32
  let bestPage = 1
  let bestDist = Number.POSITIVE_INFINITY

  pages.forEach((page) => {
    const box = page.getBoundingClientRect()
    const mid = (box.top + box.bottom) / 2
    const dist = Math.abs(mid - focusY)
    const pageNum = Number(page.dataset.pageIndex ?? 0) + 1
    if (dist < bestDist) {
      bestDist = dist
      bestPage = pageNum
    }
  })

  return bestPage
}

/** Estimate Word "page" from scroll position when pageCount is known. */
export function detectCurrentWordPage(host: HTMLElement, pageCount: number): number | null {
  if (!pageCount || pageCount < 1) return null
  const viewer = host.querySelector('.word-viewer') as HTMLElement | null
  const el = viewer ?? host
  const maxScroll = Math.max(1, el.scrollHeight - host.clientHeight)
  const ratio = Math.min(1, Math.max(0, host.scrollTop / maxScroll))
  return Math.min(pageCount, Math.max(1, Math.round(ratio * (pageCount - 1)) + 1))
}

function progressForRange(
  currentPage: number,
  pageStart: number,
  pageEnd: number,
  meta: { day: number; title: string; bookTitle?: string },
): MilestoneReadingProgress {
  const pagesInMilestone = Math.max(1, pageEnd - pageStart + 1)
  const pagesDoneInMilestone = Math.min(
    pagesInMilestone,
    Math.max(0, currentPage - pageStart + 1),
  )
  // Before the range → 0; inside → proportional; after → full
  let ratio = 0
  if (currentPage < pageStart) ratio = 0
  else if (currentPage >= pageEnd) ratio = 1
  else ratio = pagesDoneInMilestone / pagesInMilestone

  return {
    day: meta.day,
    title: meta.title,
    bookTitle: meta.bookTitle,
    pageStart,
    pageEnd,
    currentPage,
    pagesInMilestone,
    pagesDoneInMilestone: Math.min(pagesInMilestone, Math.max(0, pagesDoneInMilestone)),
    ratio,
    label: `Day ${meta.day} · pages ${pageStart}–${pageEnd}`,
  }
}

/** Pick the milestone that best matches the current reading page. */
export function getLiveMilestoneProgress(options: {
  currentPage: number | null
  bookPlan?: StudyPlan | null
  libraryPlan?: MultiBookStudyPlan | null
  bookId?: string
}): MilestoneReadingProgress | null {
  const page = options.currentPage
  if (!page || page < 1) return null

  type Candidate = {
    day: number
    title: string
    bookTitle?: string
    pageStart: number
    pageEnd: number
  }

  const candidates: Candidate[] = []

  for (const m of options.bookPlan?.milestones ?? []) {
    if (!m.pageStart || !m.pageEnd) continue
    candidates.push({
      day: m.day,
      title: m.title,
      pageStart: m.pageStart,
      pageEnd: m.pageEnd,
    })
  }

  for (const m of options.libraryPlan?.milestones ?? []) {
    if (options.bookId && m.bookId !== options.bookId) continue
    if (!m.pageStart || !m.pageEnd) continue
    candidates.push({
      day: m.day,
      title: m.title,
      bookTitle: m.bookTitle,
      pageStart: m.pageStart,
      pageEnd: m.pageEnd,
    })
  }

  if (!candidates.length) return null

  const containing = candidates.find((c) => page >= c.pageStart && page <= c.pageEnd)
  if (containing) return progressForRange(page, containing.pageStart, containing.pageEnd, containing)

  const upcoming = candidates
    .filter((c) => c.pageStart > page)
    .sort((a, b) => a.pageStart - b.pageStart)[0]
  if (upcoming) return progressForRange(page, upcoming.pageStart, upcoming.pageEnd, upcoming)

  const past = [...candidates].sort((a, b) => b.pageEnd - a.pageEnd)[0]
  return progressForRange(page, past.pageStart, past.pageEnd, past)
}
