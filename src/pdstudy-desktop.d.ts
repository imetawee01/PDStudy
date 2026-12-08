/** Optional Electron bridge (present only in PDStudy desktop). */
interface PdStudyDesktopApi {
  isDesktop: true
  platform: string
  getDataPath: () => Promise<{ rootDir: string; filesDir: string; dbPath: string }>
  dialog: {
    /** Preferred: export entirely in main process (keeps large files off IPC). */
    exportBackup?: () => Promise<{
      ok: boolean
      filePath?: string
      bookCount?: number
      fileCount?: number
    }>
    /** Preferred: import entirely in main process. */
    importBackup?: (mode: 'merge' | 'replace') => Promise<{
      ok: boolean
      filePath?: string
      count?: number
      withFiles?: number
      settings?: import('./types').ReaderSettings | null
      missingFileIds?: string[]
    }>
    saveBackup: (backup: unknown) => Promise<{ ok: boolean; filePath?: string }>
    openBackup: () => Promise<{
      ok: boolean
      backup?: import('./lib/libraryDb').LibraryBackup
      filePath?: string
    }>
  }
}

interface Window {
  pdstudy?: PdStudyDesktopApi
}
