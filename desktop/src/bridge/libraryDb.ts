/**
 * Desktop library API — same surface as the web IndexedDB libraryDb.
 * Data lives on local disk (SQLite + files/) via Electron IPC.
 * Backup JSON is LibraryBackup v1 — interchangeable with the web app.
 */

import type {
  BookReaderSettings,
  MultiBookStudyPlan,
  ReaderSettings,
} from '../../../src/types'
import { DEFAULT_SETTINGS } from '../../../src/types'

export const BACKUP_VERSION = 1

export interface BookRecord {
  id: string
  title: string
  shelfColor: string
  fileName: string
  type: 'pdf' | 'word'
  createdAt: number
  updatedAt: number
  highlights: import('../../../src/types').Highlight[]
  notes: import('../../../src/types').Note[]
  dictionary: import('../../../src/types').DictionaryEntry[]
  collections: import('../../../src/types').LearningCollection[]
  studyPlan?: import('../../../src/types').StudyPlan | null
  pageCount?: number | null
  settings?: BookReaderSettings | null
}

export interface BookListItem extends BookRecord {
  fileSize: number
}

export interface StorageEstimateInfo {
  usage: number
  quota: number
  usageRatio: number
  free?: number
  dataPath?: string
}

export interface LibraryBackup {
  version: number
  exportedAt: number
  settings: ReaderSettings
  books: BookRecord[]
  files: { id: string; dataBase64: string }[]
  libraryStudyPlan?: MultiBookStudyPlan | null
}

type DesktopApi = {
  isDesktop: true
  platform: string
  getDataPath: () => Promise<{ rootDir: string; filesDir: string; dbPath: string }>
  library: {
    listBooks: () => Promise<BookRecord[]>
    listBooksWithSizes: () => Promise<BookListItem[]>
    getBook: (id: string) => Promise<BookRecord | undefined>
    getFile: (id: string) => Promise<ArrayBuffer | undefined>
    getFileSize: (id: string) => Promise<number>
    saveBook: (book: BookRecord, data?: ArrayBuffer) => Promise<void>
    updateBookState: (
      id: string,
      patch: Partial<
        Pick<
          BookRecord,
          | 'title'
          | 'shelfColor'
          | 'highlights'
          | 'notes'
          | 'dictionary'
          | 'collections'
          | 'studyPlan'
          | 'pageCount'
          | 'settings'
        >
      >,
    ) => Promise<BookRecord | undefined>
    deleteBook: (id: string) => Promise<void>
    getSettings: () => Promise<ReaderSettings>
    setSettings: (settings: ReaderSettings) => Promise<void>
    getLibraryStudyPlan: () => Promise<MultiBookStudyPlan | null>
    setLibraryStudyPlan: (plan: MultiBookStudyPlan | null) => Promise<void>
    estimateStorage: () => Promise<StorageEstimateInfo>
    exportBackup: () => Promise<LibraryBackup>
    importBackup: (backup: LibraryBackup, mode?: 'merge' | 'replace') => Promise<number>
  }
  dialog: {
    exportBackup: () => Promise<{
      ok: boolean
      filePath?: string
      bookCount?: number
      fileCount?: number
    }>
    importBackup: (mode: 'merge' | 'replace') => Promise<{
      ok: boolean
      filePath?: string
      count?: number
      withFiles?: number
      settings?: ReaderSettings | null
      missingFileIds?: string[]
    }>
    saveBackup: (backup: LibraryBackup) => Promise<{ ok: boolean; filePath?: string }>
    openBackup: () => Promise<{ ok: boolean; backup?: LibraryBackup; filePath?: string }>
  }
}

declare global {
  interface Window {
    pdstudy?: DesktopApi
  }
}

function api(): DesktopApi {
  if (!window.pdstudy) {
    throw new Error('PDStudy desktop bridge is not available. Run inside the Electron app.')
  }
  return window.pdstudy
}

export function normalizeBook(book: BookRecord): BookRecord {
  return {
    ...book,
    highlights: book.highlights ?? [],
    notes: book.notes ?? [],
    dictionary: book.dictionary ?? [],
    collections: book.collections ?? [],
    studyPlan: book.studyPlan ?? null,
    pageCount: book.pageCount ?? null,
    settings: book.settings ?? null,
  }
}

export function mergeSettings(saved?: Partial<ReaderSettings> | null): ReaderSettings {
  const merged = {
    ...DEFAULT_SETTINGS,
    ...(saved ?? {}),
    quickPanel: {
      ...DEFAULT_SETTINGS.quickPanel,
      ...(saved?.quickPanel ?? {}),
    },
  }
  // Map web-dev proxy paths to direct localhost URLs for the desktop shell
  if (merged.llmBaseUrl === '/ollama') merged.llmBaseUrl = 'http://127.0.0.1:11434'
  if (merged.llmBaseUrl === '/lmstudio') merged.llmBaseUrl = 'http://127.0.0.1:1234'
  return merged
}

export function applyBookSettings(
  base: ReaderSettings,
  book?: BookReaderSettings | null,
): ReaderSettings {
  if (!book) return base
  return {
    ...base,
    ...book,
    quickPanel: {
      ...base.quickPanel,
      ...(book.quickPanel ?? {}),
    },
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit === 0 ? 0 : value >= 10 ? 0 : 1
  return `${value.toFixed(digits)} ${units[unit]}`
}

function toArrayBuffer(data: unknown): ArrayBuffer | undefined {
  if (!data) return undefined
  if (data instanceof ArrayBuffer) return data.slice(0)
  if (ArrayBuffer.isView(data)) {
    const view = data as ArrayBufferView
    // Copy so pdf.js never receives a detached/shared IPC buffer
    return Uint8Array.from(
      new Uint8Array(view.buffer, view.byteOffset, view.byteLength),
    ).buffer
  }
  return undefined
}

export const libraryDb = {
  async listBooks(): Promise<BookRecord[]> {
    const books = await api().library.listBooks()
    return books.map(normalizeBook)
  },

  async listBooksWithSizes(): Promise<BookListItem[]> {
    const books = await api().library.listBooksWithSizes()
    return books.map((b) => ({ ...normalizeBook(b), fileSize: b.fileSize }))
  },

  async getBook(id: string): Promise<BookRecord | undefined> {
    const book = await api().library.getBook(id)
    return book ? normalizeBook(book) : undefined
  },

  async getFile(id: string): Promise<ArrayBuffer | undefined> {
    const data = await api().library.getFile(id)
    return toArrayBuffer(data)
  },

  async getFileSize(id: string): Promise<number> {
    return api().library.getFileSize(id)
  },

  async saveBook(book: BookRecord, data?: ArrayBuffer): Promise<void> {
    await api().library.saveBook(normalizeBook(book), data)
  },

  async updateBookState(
    id: string,
    patch: Partial<
      Pick<
        BookRecord,
        | 'title'
        | 'shelfColor'
        | 'highlights'
        | 'notes'
        | 'dictionary'
        | 'collections'
        | 'studyPlan'
        | 'pageCount'
        | 'settings'
      >
    >,
  ): Promise<BookRecord | undefined> {
    const next = await api().library.updateBookState(id, patch)
    return next ? normalizeBook(next) : undefined
  },

  async deleteBook(id: string): Promise<void> {
    await api().library.deleteBook(id)
  },

  async getSettings(): Promise<ReaderSettings> {
    return mergeSettings(await api().library.getSettings())
  },

  async setSettings(settings: ReaderSettings): Promise<void> {
    await api().library.setSettings(mergeSettings(settings))
  },

  async estimateStorage(): Promise<StorageEstimateInfo> {
    return api().library.estimateStorage()
  },

  async getLibraryStudyPlan(): Promise<MultiBookStudyPlan | null> {
    return api().library.getLibraryStudyPlan()
  },

  async setLibraryStudyPlan(plan: MultiBookStudyPlan | null): Promise<void> {
    await api().library.setLibraryStudyPlan(plan)
  },

  async exportBackup(): Promise<LibraryBackup> {
    return api().library.exportBackup()
  },

  async importBackup(backup: LibraryBackup, mode: 'merge' | 'replace' = 'merge'): Promise<number> {
    return api().library.importBackup(backup, mode)
  },
}
