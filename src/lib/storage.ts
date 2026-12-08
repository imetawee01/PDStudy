import type { ReaderSettings } from '../types'
import { DEFAULT_SETTINGS } from '../types'
import { libraryDb, mergeSettings } from './libraryDb'

/**
 * Thin settings facade over IndexedDB.
 * Sync helpers remain for first paint; async methods are the source of truth.
 */
export const storage = {
  /** Immediate defaults for first render before IndexedDB loads. */
  getSettingsSync(): ReaderSettings {
    return { ...DEFAULT_SETTINGS, quickPanel: { ...DEFAULT_SETTINGS.quickPanel } }
  },

  async getSettings(): Promise<ReaderSettings> {
    return libraryDb.getSettings()
  },

  async setSettings(settings: ReaderSettings): Promise<void> {
    await libraryDb.setSettings(mergeSettings(settings))
  },
}
