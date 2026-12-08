export type DocType = 'pdf' | 'word'

export interface LoadedDocument {
  id: string
  name: string
  type: DocType
  data: ArrayBuffer
  html?: string
}

export interface HighlightRect {
  pageIndex: number
  top: number
  left: number
  width: number
  height: number
}

export interface Highlight {
  id: string
  documentId: string
  text: string
  color: string
  createdAt: number
  /** Word/HTML highlight marker id */
  markId?: string
  /** PDF absolute rects relative to page (percent-based) */
  rects?: HighlightRect[]
}

export interface Note {
  id: string
  documentId: string
  documentName: string
  text: string
  color: string
  createdAt: number
  updatedAt: number
  /** Anchor in PDF (page-relative) or Word viewer */
  rects?: HighlightRect[]
  markId?: string
}

export interface DictionaryEntry {
  id: string
  word: string
  definition: string
  language: string
  color: string
  createdAt: number
  updatedAt: number
  documentId?: string
  rects?: HighlightRect[]
  markId?: string
}

/** Grouped chapter learning pack (notes + dictionary + AI chats). */
export interface LearningCollection {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  color: string
  noteIds: string[]
  dictionaryIds: string[]
}

export type MilestoneStatus = 'todo' | 'doing' | 'done'

/** One daily (or unit) milestone inside a book study plan. */
export interface StudyMilestone {
  id: string
  day: number
  title: string
  description: string
  status: MilestoneStatus
  /** Optional reading target, e.g. pages 1–20 */
  targetLabel?: string
  /** Inclusive page range for this day (when page count is known) */
  pageStart?: number
  pageEnd?: number
  completedAt?: number
}

/** Per-book study plan with day-based milestones. */
export interface StudyPlan {
  id: string
  totalDays: number
  createdAt: number
  updatedAt: number
  /** How the plan was built */
  source: 'manual' | 'simple' | 'llm'
  summary?: string
  startDate?: string
  milestones: StudyMilestone[]
}

/** One day goal inside a multi-book (week/month) study plan. */
export interface MultiBookMilestone {
  id: string
  day: number
  bookId: string
  bookTitle: string
  shelfColor?: string
  title: string
  description: string
  status: MilestoneStatus
  targetLabel?: string
  pageStart?: number
  pageEnd?: number
  completedAt?: number
}

/** Selected page window for a book inside a multi-book plan. */
export interface MultiBookPageRange {
  bookId: string
  pageFrom: number
  pageTo: number
}

/** Library-level plan spanning several selected books. */
export interface MultiBookStudyPlan {
  id: string
  title: string
  totalDays: number
  bookIds: string[]
  /** Optional page windows used when building the plan */
  bookRanges?: MultiBookPageRange[]
  createdAt: number
  updatedAt: number
  source: 'simple' | 'llm'
  summary?: string
  milestones: MultiBookMilestone[]
}

export type VoiceGender = 'female' | 'male'

export type QuickPanelPlace = 'top' | 'bottom' | 'left' | 'right' | 'free'

export interface QuickPanelLayout {
  place: QuickPanelPlace
  /** Used when place === 'free' (percent of viewport) */
  x: number
  y: number
}

export type LlmProvider = 'auto' | 'ollama' | 'openai-compatible'

export interface ReaderSettings {
  fontSize: number
  fontColor: string
  voiceGender: VoiceGender
  speechLang: string
  speechRate: number
  /** Optional exact system voice URI for higher-quality TTS */
  voiceURI: string
  quickPanel: QuickPanelLayout
  /** Preferred languages for Translate + dictionary auto-fill */
  translateSource: string
  translateTarget: string
  /** Local LLM (Ollama / LM Studio) */
  llmBaseUrl: string
  llmModel: string
  llmProvider: LlmProvider
  /** Language the LLM should reply in (`auto` = match the selected text) */
  llmReplyLanguage: string
}

/** Per-book overrides (size, color, voice, translate, AI reply language, etc.). */
export type BookReaderSettings = Partial<ReaderSettings>

export type SidePanel = 'none' | 'notes' | 'dictionary'

export const HIGHLIGHT_COLORS = [
  '#FFE066',
  '#FFADAD',
  '#9BF6FF',
  '#CAFFBF',
  '#FFC6FF',
  '#FDFFB6',
  '#A0C4FF',
  '#BDB2FF',
  '#FFD6A5',
  '#E0BBE4',
] as const

export const SHELF_COLORS = [
  '#2E7D62',
  '#1F4E5F',
  '#8B4513',
  '#A33B2D',
  '#3D5A80',
  '#6B4F3A',
  '#5C4B7A',
  '#2F3E46',
  '#B5651D',
  '#0E4D4D',
] as const

export const TRANSLATE_LANGUAGES = [
  { code: 'ar', label: 'Arabic' },
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'French' },
  { code: 'es', label: 'Spanish' },
  { code: 'de', label: 'German' },
  { code: 'tr', label: 'Turkish' },
  { code: 'ur', label: 'Urdu' },
  { code: 'hi', label: 'Hindi' },
  { code: 'zh', label: 'Chinese' },
  { code: 'ja', label: 'Japanese' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'ru', label: 'Russian' },
] as const

export const SPEECH_LANGUAGES = [
  { code: 'ar-SA', label: 'Arabic' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'fr-FR', label: 'French' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'de-DE', label: 'German' },
  { code: 'tr-TR', label: 'Turkish' },
] as const

export const DEFAULT_QUICK_PANEL: QuickPanelLayout = {
  place: 'top',
  x: 50,
  y: 12,
}

export const DEFAULT_SETTINGS: ReaderSettings = {
  fontSize: 18,
  fontColor: '#1a1a1a',
  voiceGender: 'female',
  speechLang: 'en-US',
  speechRate: 0.95,
  voiceURI: '',
  quickPanel: DEFAULT_QUICK_PANEL,
  translateSource: 'en',
  translateTarget: 'ar',
  llmBaseUrl: '/ollama',
  llmModel: '',
  llmProvider: 'auto',
  llmReplyLanguage: 'en',
}
