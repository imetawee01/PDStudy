import type {
  BookReaderSettings,
  DictionaryEntry,
  DocType,
  Highlight,
  LearningCollection,
  MultiBookStudyPlan,
  Note,
  ReaderSettings,
  StudyPlan,
} from '../types'
import { DEFAULT_SETTINGS } from '../types'

const DB_NAME = 'pdstudy-library'
const DB_VERSION = 2
const SETTINGS_KEY = 'reader'
const LIBRARY_PLAN_KEY = 'libraryStudyPlan'
const LEGACY_SETTINGS_KEY = 'pdfreader.settings'
/** Shared with PDStudy desktop — backups round-trip between web and desktop. */
const BACKUP_VERSION = 1

export interface BookRecord {
  id: string
  title: string
  shelfColor: string
  fileName: string
  type: DocType
  createdAt: number
  updatedAt: number
  highlights: Highlight[]
  notes: Note[]
  dictionary: DictionaryEntry[]
  collections: LearningCollection[]
  studyPlan?: StudyPlan | null
  /** Known / counted page count for planning */
  pageCount?: number | null
  /** Per-book reader options (font size, color, voice, …) */
  settings?: BookReaderSettings | null
}

export interface BookFileRecord {
  id: string
  data: ArrayBuffer
}

export interface BookListItem extends BookRecord {
  fileSize: number
}

export interface StorageEstimateInfo {
  usage: number
  quota: number
  usageRatio: number
  /** Present in the desktop app (SQLite library folder on disk). */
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

interface MetaRecord {
  id: string
  value: unknown
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('books')) {
        db.createObjectStore('books', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('files')) {
        db.createObjectStore('files', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Failed to open library DB'))
  })
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
  })
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })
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
  return {
    ...DEFAULT_SETTINGS,
    ...(saved ?? {}),
    quickPanel: {
      ...DEFAULT_SETTINGS.quickPanel,
      ...(saved?.quickPanel ?? {}),
    },
  }
}

/** Merge per-book overrides onto a base settings object. */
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

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunk = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

function readLegacyLocalSettings(): Partial<ReaderSettings> | null {
  try {
    const raw = localStorage.getItem(LEGACY_SETTINGS_KEY)
    if (!raw) return null
    return JSON.parse(raw) as Partial<ReaderSettings>
  } catch {
    return null
  }
}

function clearLegacyLocalStorage() {
  try {
    localStorage.removeItem(LEGACY_SETTINGS_KEY)
    localStorage.removeItem('pdfreader.notes')
    localStorage.removeItem('pdfreader.dictionary')
    localStorage.removeItem('pdfreader.highlights')
  } catch {
    // ignore
  }
}

function quotaMessage(err: unknown): string {
  const name = err instanceof DOMException ? err.name : ''
  const message = err instanceof Error ? err.message : String(err)
  if (
    name === 'QuotaExceededError' ||
    /quota/i.test(message) ||
    /storage/i.test(message)
  ) {
    return 'Storage is full. Delete unused books or export a backup, then free space.'
  }
  return message || 'Database operation failed'
}

export const libraryDb = {
  async listBooks(): Promise<BookRecord[]> {
    const db = await openDb()
    const tx = db.transaction('books', 'readonly')
    const books = await reqToPromise(tx.objectStore('books').getAll())
    await txDone(tx)
    return books.map(normalizeBook).sort((a, b) => b.updatedAt - a.updatedAt)
  },

  async listBooksWithSizes(): Promise<BookListItem[]> {
    const db = await openDb()
    const tx = db.transaction(['books', 'files'], 'readonly')
    const books = (await reqToPromise(tx.objectStore('books').getAll())).map(normalizeBook)
    const files = await reqToPromise(tx.objectStore('files').getAll())
    await txDone(tx)
    const sizeById = new Map(files.map((f) => [f.id, f.data?.byteLength ?? 0]))
    return books
      .map((book) => ({ ...book, fileSize: sizeById.get(book.id) ?? 0 }))
      .sort((a, b) => b.updatedAt - a.updatedAt)
  },

  async getBook(id: string): Promise<BookRecord | undefined> {
    const db = await openDb()
    const tx = db.transaction('books', 'readonly')
    const book = await reqToPromise(tx.objectStore('books').get(id))
    await txDone(tx)
    return book ? normalizeBook(book) : undefined
  },

  async getFile(id: string): Promise<ArrayBuffer | undefined> {
    const db = await openDb()
    const tx = db.transaction('files', 'readonly')
    const file = await reqToPromise(tx.objectStore('files').get(id))
    await txDone(tx)
    return file?.data
  },

  async getFileSize(id: string): Promise<number> {
    const data = await this.getFile(id)
    return data?.byteLength ?? 0
  },

  async saveBook(book: BookRecord, data?: ArrayBuffer): Promise<void> {
    try {
      const db = await openDb()
      const tx = db.transaction(data ? ['books', 'files'] : ['books'], 'readwrite')
      tx.objectStore('books').put(normalizeBook(book))
      if (data) {
        tx.objectStore('files').put({ id: book.id, data } satisfies BookFileRecord)
      }
      await txDone(tx)
    } catch (err) {
      throw new Error(quotaMessage(err))
    }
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
    try {
      const db = await openDb()
      const tx = db.transaction('books', 'readwrite')
      const store = tx.objectStore('books')
      const existing = await reqToPromise(store.get(id))
      if (!existing) {
        await txDone(tx)
        return undefined
      }
      const next = normalizeBook({
        ...existing,
        ...patch,
        updatedAt: Date.now(),
      })
      store.put(next)
      await txDone(tx)
      return next
    } catch (err) {
      throw new Error(quotaMessage(err))
    }
  },

  async deleteBook(id: string): Promise<void> {
    const db = await openDb()
    const tx = db.transaction(['books', 'files'], 'readwrite')
    tx.objectStore('books').delete(id)
    tx.objectStore('files').delete(id)
    await txDone(tx)
  },

  async getSettings(): Promise<ReaderSettings> {
    const db = await openDb()
    const tx = db.transaction('meta', 'readonly')
    const row = (await reqToPromise(
      tx.objectStore('meta').get(SETTINGS_KEY),
    )) as MetaRecord | undefined
    await txDone(tx)

    if (row?.value) {
      return mergeSettings(row.value as Partial<ReaderSettings>)
    }

    const legacy = readLegacyLocalSettings()
    const settings = mergeSettings(legacy)
    await this.setSettings(settings)
    if (legacy) clearLegacyLocalStorage()
    return settings
  },

  async setSettings(settings: ReaderSettings): Promise<void> {
    try {
      const db = await openDb()
      const tx = db.transaction('meta', 'readwrite')
      const record: MetaRecord = { id: SETTINGS_KEY, value: mergeSettings(settings) }
      tx.objectStore('meta').put(record)
      await txDone(tx)
    } catch (err) {
      throw new Error(quotaMessage(err))
    }
  },

  async estimateStorage(): Promise<StorageEstimateInfo> {
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate()
        const usage = est.usage ?? 0
        const quota = est.quota ?? 0
        return {
          usage,
          quota,
          usageRatio: quota > 0 ? usage / quota : 0,
        }
      }
    } catch {
      // fall through
    }

    const books = await this.listBooksWithSizes()
    const usage = books.reduce((sum, b) => sum + b.fileSize, 0)
    return { usage, quota: 0, usageRatio: 0 }
  },

  async getLibraryStudyPlan(): Promise<MultiBookStudyPlan | null> {
    const db = await openDb()
    const tx = db.transaction('meta', 'readonly')
    const row = (await reqToPromise(
      tx.objectStore('meta').get(LIBRARY_PLAN_KEY),
    )) as MetaRecord | undefined
    await txDone(tx)
    return (row?.value as MultiBookStudyPlan | null | undefined) ?? null
  },

  async setLibraryStudyPlan(plan: MultiBookStudyPlan | null): Promise<void> {
    try {
      const db = await openDb()
      const tx = db.transaction('meta', 'readwrite')
      if (plan) {
        tx.objectStore('meta').put({ id: LIBRARY_PLAN_KEY, value: plan } satisfies MetaRecord)
      } else {
        tx.objectStore('meta').delete(LIBRARY_PLAN_KEY)
      }
      await txDone(tx)
    } catch (err) {
      throw new Error(quotaMessage(err))
    }
  },

  async exportBackup(): Promise<LibraryBackup> {
    const db = await openDb()
    const tx = db.transaction(['books', 'files', 'meta'], 'readonly')
    const books = (await reqToPromise(tx.objectStore('books').getAll())).map(normalizeBook)
    const files = await reqToPromise(tx.objectStore('files').getAll())
    const settingsRow = (await reqToPromise(
      tx.objectStore('meta').get(SETTINGS_KEY),
    )) as MetaRecord | undefined
    const planRow = (await reqToPromise(
      tx.objectStore('meta').get(LIBRARY_PLAN_KEY),
    )) as MetaRecord | undefined
    await txDone(tx)

    return {
      version: BACKUP_VERSION,
      exportedAt: Date.now(),
      settings: mergeSettings(settingsRow?.value as Partial<ReaderSettings> | undefined),
      books,
      files: files.map((f) => ({
        id: f.id,
        dataBase64: arrayBufferToBase64(f.data),
      })),
      libraryStudyPlan: (planRow?.value as MultiBookStudyPlan | null | undefined) ?? null,
    }
  },

  async importBackup(backup: LibraryBackup, mode: 'merge' | 'replace' = 'merge'): Promise<number> {
    if (!backup || typeof backup !== 'object') {
      throw new Error('Invalid backup file')
    }
    if (!Array.isArray(backup.books) || !Array.isArray(backup.files)) {
      throw new Error('Backup is missing books or files')
    }

    try {
      const db = await openDb()
      const tx = db.transaction(['books', 'files', 'meta'], 'readwrite')
      const bookStore = tx.objectStore('books')
      const fileStore = tx.objectStore('files')
      const metaStore = tx.objectStore('meta')

      if (mode === 'replace') {
        await reqToPromise(bookStore.clear())
        await reqToPromise(fileStore.clear())
      }

      for (const book of backup.books) {
        bookStore.put(normalizeBook(book))
      }

      const fileMap = new Map(backup.files.map((f) => [f.id, f.dataBase64]))
      for (const book of backup.books) {
        const b64 = fileMap.get(book.id)
        if (!b64) continue
        fileStore.put({ id: book.id, data: base64ToArrayBuffer(b64) } satisfies BookFileRecord)
      }

      if (backup.settings) {
        metaStore.put({
          id: SETTINGS_KEY,
          value: mergeSettings(backup.settings),
        } satisfies MetaRecord)
      }

      if (backup.libraryStudyPlan !== undefined) {
        if (backup.libraryStudyPlan) {
          metaStore.put({
            id: LIBRARY_PLAN_KEY,
            value: backup.libraryStudyPlan,
          } satisfies MetaRecord)
        } else if (mode === 'replace') {
          metaStore.delete(LIBRARY_PLAN_KEY)
        }
      }

      await txDone(tx)
      return backup.books.length
    } catch (err) {
      throw new Error(quotaMessage(err))
    }
  },
}
