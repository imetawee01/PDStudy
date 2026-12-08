import { nanoid } from 'nanoid'
import type { ReaderSettings, StudyMilestone, StudyPlan } from '../types'
import { chatWithLocalLlm } from './llm'

export function studyPlanProgress(plan: StudyPlan | null | undefined): {
  done: number
  total: number
  ratio: number
} {
  const total = plan?.milestones.length ?? 0
  const done = plan?.milestones.filter((m) => m.status === 'done').length ?? 0
  return { done, total, ratio: total ? done / total : 0 }
}

export function buildSimpleStudyPlan(options: {
  bookTitle: string
  totalDays: number
  totalPages?: number
  startDate?: string
}): StudyPlan {
  const days = Math.max(1, Math.min(365, Math.round(options.totalDays)))
  const pages = options.totalPages && options.totalPages > 0 ? options.totalPages : undefined
  const now = Date.now()
  const milestones: StudyMilestone[] = []

  for (let day = 1; day <= days; day++) {
    let targetLabel: string | undefined
    let pageStart: number | undefined
    let pageEnd: number | undefined
    let title = `Day ${day}`
    let description = `Study day ${day} of ${days} for “${options.bookTitle}”. Mark Done when you finish today’s reading goal.`

    if (pages) {
      pageStart = Math.floor(((day - 1) * pages) / days) + 1
      pageEnd = Math.max(pageStart, Math.floor((day * pages) / days))
      targetLabel = `Pages ${pageStart}–${pageEnd}`
      title = `Read pages ${pageStart}–${pageEnd}`
      const pageCount = pageEnd - pageStart + 1
      description = `Milestone goal: finish through page ${pageEnd} (about ${pageCount} page${pageCount === 1 ? '' : 's'} today). Then mark Done.`
    }

    milestones.push({
      id: nanoid(),
      day,
      title,
      description,
      status: day === 1 ? 'doing' : 'todo',
      targetLabel,
      pageStart,
      pageEnd,
    })
  }

  return {
    id: nanoid(),
    totalDays: days,
    createdAt: now,
    updatedAt: now,
    source: 'simple',
    summary: pages
      ? `${days}-day plan covering about ${pages} pages.`
      : `${days}-day study plan for “${options.bookTitle}”.`,
    startDate: options.startDate,
    milestones,
  }
}

function extractJsonObject(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const raw = (fenced?.[1] ?? text).trim()
  try {
    return JSON.parse(raw)
  } catch {
    const start = raw.indexOf('{')
    const end = raw.lastIndexOf('}')
    if (start >= 0 && end > start) {
      return JSON.parse(raw.slice(start, end + 1))
    }
    throw new Error('Could not parse plan JSON from the model')
  }
}

export async function buildLlmStudyPlan(options: {
  bookTitle: string
  totalDays: number
  totalPages?: number
  focus?: string
  settings: ReaderSettings
  signal?: AbortSignal
}): Promise<StudyPlan> {
  const days = Math.max(1, Math.min(365, Math.round(options.totalDays)))
  if (!options.settings.llmModel.trim()) {
    throw new Error('Choose a local LLM model in AI settings first')
  }

  const pageHint = options.totalPages
    ? `The book has about ${options.totalPages} pages.`
    : 'Page count is unknown; plan by chapters/topics conceptually.'
  const focusHint = options.focus?.trim()
    ? `Learner focus: ${options.focus.trim()}`
    : 'General comprehension and retention.'

  const messages = [
    {
      role: 'system' as const,
      content:
        'You are a study coach. Create a realistic day-by-day reading plan. Reply with ONLY valid JSON, no markdown.',
    },
    {
      role: 'user' as const,
      content: `Create a ${days}-day study plan for the book "${options.bookTitle}".
${pageHint}
${focusHint}

Return JSON exactly in this shape:
{
  "summary": "one short sentence",
  "milestones": [
    {
      "day": 1,
      "title": "short title",
      "description": "what to do that day",
      "targetLabel": "optional pages/chapters e.g. Pages 1-12"
    }
  ]
}

Rules:
- Exactly ${days} milestones, days 1..${days}
- Keep titles short
- Descriptions must be actionable and specific
- Spread reading evenly; leave lighter review near the end if useful`,
    },
  ]

  const reply = await chatWithLocalLlm({
    baseUrl: options.settings.llmBaseUrl,
    model: options.settings.llmModel,
    provider: options.settings.llmProvider,
    messages,
    signal: options.signal,
  })

  const parsed = extractJsonObject(reply) as {
    summary?: string
    milestones?: Array<{
      day?: number
      title?: string
      description?: string
      targetLabel?: string
    }>
  }

  const byDay = new Map<number, Omit<StudyMilestone, 'pageStart' | 'pageEnd' | 'status' | 'id'> & {
    day: number
    title: string
    description: string
    targetLabel?: string
  }>()
  for (const item of parsed.milestones ?? []) {
    const day = Number(item.day)
    if (!Number.isFinite(day) || day < 1 || day > days) continue
    byDay.set(day, {
      day,
      title: (item.title || `Day ${day}`).trim().slice(0, 80),
      description: (item.description || `Study day ${day}.`).trim().slice(0, 500),
      targetLabel: item.targetLabel?.trim().slice(0, 80) || undefined,
    })
  }

  // Fill any missing days with simple fallbacks; keep page ranges from the even split
  const simple = buildSimpleStudyPlan({
    bookTitle: options.bookTitle,
    totalDays: days,
    totalPages: options.totalPages,
  })
  const milestones = simple.milestones.map((fallback) => {
    const ai = byDay.get(fallback.day)
    if (!ai) return fallback
    return {
      ...fallback,
      title: ai.title || fallback.title,
      description: ai.description || fallback.description,
      targetLabel: fallback.targetLabel || ai.targetLabel,
    }
  })

  const now = Date.now()
  return {
    id: nanoid(),
    totalDays: days,
    createdAt: now,
    updatedAt: now,
    source: 'llm',
    summary: parsed.summary?.trim() || simple.summary,
    milestones,
  }
}

export function setMilestoneStatus(
  plan: StudyPlan,
  milestoneId: string,
  status: StudyMilestone['status'],
): StudyPlan {
  const now = Date.now()
  return {
    ...plan,
    updatedAt: now,
    milestones: plan.milestones.map((m) =>
      m.id === milestoneId
        ? {
            ...m,
            status,
            completedAt: status === 'done' ? now : undefined,
          }
        : m,
    ),
  }
}
