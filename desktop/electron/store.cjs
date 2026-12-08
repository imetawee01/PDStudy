/**
 * Local HDD storage for PDStudy desktop.
 * - SQLite via sql.js (bundled WASM — created on first launch, no separate install)
 * - Binary book files under <userData>/library/files/{id}.bin
 * Backup JSON matches the web IndexedDB export (LibraryBackup v1).
 */

const fs = require('node:fs')
const path = require('node:path')

const SETTINGS_KEY = 'reader'
const LIBRARY_PLAN_KEY = 'libraryStudyPlan'
const BACKUP_VERSION = 1

const DEFAULT_SETTINGS = {
  fontSize: 18,
  fontColor: '#1a1a1a',
  voiceGender: 'female',
  speechLang: 'en-US',
  speechRate: 0.95,
  voiceURI: '',
  quickPanel: { place: 'top', x: 50, y: 12 },
  translateSource: 'en',
  translateTarget: 'ar',
  llmBaseUrl: 'http://127.0.0.1:11434',
  llmModel: '',
  llmProvider: 'auto',
  llmReplyLanguage: 'en',
}

/** @type {import('sql.js').Database | null} */
let db = null
let SQL = null
let rootDir = ''
let filesDir = ''
let dbPath = ''
let persistTimer = null

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
}

function mergeSettings(saved) {
  return {
    ...DEFAULT_SETTINGS,
    ...(saved ?? {}),
    quickPanel: {
      ...DEFAULT_SETTINGS.quickPanel,
      ...(saved?.quickPanel ?? {}),
    },
  }
}

function normalizeBook(book) {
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

function rowToBook(row) {
  if (!row) return undefined
  return normalizeBook({
    id: row.id,
    title: row.title,
    shelfColor: row.shelf_color,
    fileName: row.file_name,
    type: row.type,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    highlights: JSON.parse(row.highlights || '[]'),
    notes: JSON.parse(row.notes || '[]'),
    dictionary: JSON.parse(row.dictionary || '[]'),
    collections: JSON.parse(row.collections || '[]'),
    studyPlan: row.study_plan ? JSON.parse(row.study_plan) : null,
    pageCount: row.page_count,
    settings: row.settings ? JSON.parse(row.settings) : null,
  })
}

function bookToParams(book) {
  const b = normalizeBook(book)
  return [
    b.id,
    b.title,
    b.shelfColor,
    b.fileName,
    b.type,
    b.createdAt,
    b.updatedAt,
    JSON.stringify(b.highlights ?? []),
    JSON.stringify(b.notes ?? []),
    JSON.stringify(b.dictionary ?? []),
    JSON.stringify(b.collections ?? []),
    b.studyPlan ? JSON.stringify(b.studyPlan) : null,
    b.pageCount ?? null,
    b.settings ? JSON.stringify(b.settings) : null,
  ]
}

function filePathFor(id) {
  return path.join(filesDir, `${id}.bin`)
}

function readFileBuffer(id) {
  const fp = filePathFor(id)
  if (!fs.existsSync(fp)) return undefined
  return fs.readFileSync(fp)
}

function writeFileBuffer(id, data) {
  const fp = filePathFor(id)
  const buf = Buffer.isBuffer(data)
    ? data
    : Buffer.from(data instanceof ArrayBuffer ? new Uint8Array(data) : data)
  fs.writeFileSync(fp, buf)
}

function deleteFileBuffer(id) {
  const fp = filePathFor(id)
  if (fs.existsSync(fp)) fs.unlinkSync(fp)
}

function fileSize(id) {
  const fp = filePathFor(id)
  try {
    return fs.statSync(fp).size
  } catch {
    return 0
  }
}

function dirSize(dir) {
  if (!fs.existsSync(dir)) return 0
  let total = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) total += dirSize(full)
    else total += fs.statSync(full).size
  }
  return total
}

function arrayBufferToBase64(buffer) {
  return Buffer.from(buffer).toString('base64')
}

function base64ToBuffer(base64) {
  return Buffer.from(base64, 'base64')
}

function diskQuota(dir) {
  try {
    if (typeof fs.statfsSync === 'function') {
      const s = fs.statfsSync(dir)
      const bsize = Number(s.bsize ?? s.frsize ?? 0)
      const blocks = Number(s.blocks ?? 0)
      const bavail = Number(s.bavail ?? s.bfree ?? 0)
      return {
        quota: bsize * blocks,
        free: bsize * bavail,
      }
    }
  } catch {
    // ignore
  }
  return { quota: 0, free: 0 }
}

function queryAll(sql, params = []) {
  const stmt = db.prepare(sql)
  if (params.length) stmt.bind(params)
  const rows = []
  while (stmt.step()) {
    rows.push(stmt.getAsObject())
  }
  stmt.free()
  return rows
}

function queryOne(sql, params = []) {
  const rows = queryAll(sql, params)
  return rows[0]
}

function run(sql, params = []) {
  db.run(sql, params)
  schedulePersist()
}

function initSchema() {
  db.run(`
    CREATE TABLE IF NOT EXISTS books (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      shelf_color TEXT NOT NULL,
      file_name TEXT NOT NULL,
      type TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      highlights TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '[]',
      dictionary TEXT NOT NULL DEFAULT '[]',
      collections TEXT NOT NULL DEFAULT '[]',
      study_plan TEXT,
      page_count INTEGER,
      settings TEXT
    );
  `)
  db.run(`
    CREATE TABLE IF NOT EXISTS meta (
      id TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `)
}

function persistNow() {
  if (!db || !dbPath) return
  const data = db.export()
  fs.writeFileSync(dbPath, Buffer.from(data))
}

function schedulePersist() {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    persistTimer = null
    try {
      persistNow()
    } catch (err) {
      console.error('[PDStudy] Failed to persist SQLite file', err)
    }
  }, 80)
}

function resolveSqlJsWasm() {
  const candidates = [
    path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    path.join(process.resourcesPath || '', 'app', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
  ]
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate
  }
  // Fallback: let sql.js locate relative to its package
  return path.join(require.resolve('sql.js'), '..', 'sql-wasm.wasm')
}

const store = {
  /**
   * Create data dirs + open/create SQLite DB on first launch / every app start.
   * @param {string} userDataPath Electron app.getPath('userData')
   */
  async init(userDataPath) {
    rootDir = path.join(userDataPath, 'library')
    filesDir = path.join(rootDir, 'files')
    dbPath = path.join(rootDir, 'pdstudy.sqlite')
    ensureDir(rootDir)
    ensureDir(filesDir)

    const initSqlJs = require('sql.js')
    const wasmPath = resolveSqlJsWasm()
    const wasmBinary = fs.readFileSync(wasmPath)
    SQL = await initSqlJs({ wasmBinary })

    if (fs.existsSync(dbPath)) {
      const fileBuffer = fs.readFileSync(dbPath)
      db = new SQL.Database(fileBuffer)
    } else {
      db = new SQL.Database()
      initSchema()
      persistNow()
    }
    initSchema()
    persistNow()

    return {
      rootDir,
      dbPath,
      filesDir,
    }
  },

  getPaths() {
    return { rootDir, filesDir, dbPath }
  },

  listBooks() {
    const rows = queryAll('SELECT * FROM books ORDER BY updated_at DESC')
    return rows.map(rowToBook)
  },

  listBooksWithSizes() {
    return this.listBooks().map((book) => ({
      ...book,
      fileSize: fileSize(book.id),
    }))
  },

  getBook(id) {
    const row = queryOne('SELECT * FROM books WHERE id = ?', [id])
    return rowToBook(row)
  },

  getFile(id) {
    return readFileBuffer(id)
  },

  getFileSize(id) {
    return fileSize(id)
  },

  saveBook(book, data) {
    const params = bookToParams(book)
    run(
      `
      INSERT INTO books (
        id, title, shelf_color, file_name, type, created_at, updated_at,
        highlights, notes, dictionary, collections, study_plan, page_count, settings
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        shelf_color = excluded.shelf_color,
        file_name = excluded.file_name,
        type = excluded.type,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        highlights = excluded.highlights,
        notes = excluded.notes,
        dictionary = excluded.dictionary,
        collections = excluded.collections,
        study_plan = excluded.study_plan,
        page_count = excluded.page_count,
        settings = excluded.settings
    `,
      params,
    )

    if (data !== undefined && data !== null) {
      writeFileBuffer(book.id, data)
    }
  },

  updateBookState(id, patch) {
    const existing = this.getBook(id)
    if (!existing) return undefined
    const next = normalizeBook({
      ...existing,
      ...patch,
      updatedAt: Date.now(),
    })
    this.saveBook(next)
    return next
  },

  deleteBook(id) {
    run('DELETE FROM books WHERE id = ?', [id])
    deleteFileBuffer(id)
  },

  getSettings() {
    const row = queryOne('SELECT value FROM meta WHERE id = ?', [SETTINGS_KEY])
    if (row?.value) {
      try {
        return mergeSettings(JSON.parse(row.value))
      } catch {
        // fall through
      }
    }
    const settings = mergeSettings(null)
    this.setSettings(settings)
    return settings
  },

  setSettings(settings) {
    const value = JSON.stringify(mergeSettings(settings))
    run(
      `
      INSERT INTO meta (id, value) VALUES (?, ?)
      ON CONFLICT(id) DO UPDATE SET value = excluded.value
    `,
      [SETTINGS_KEY, value],
    )
  },

  getLibraryStudyPlan() {
    const row = queryOne('SELECT value FROM meta WHERE id = ?', [LIBRARY_PLAN_KEY])
    if (!row?.value) return null
    try {
      return JSON.parse(row.value)
    } catch {
      return null
    }
  },

  setLibraryStudyPlan(plan) {
    if (plan) {
      run(
        `
        INSERT INTO meta (id, value) VALUES (?, ?)
        ON CONFLICT(id) DO UPDATE SET value = excluded.value
      `,
        [LIBRARY_PLAN_KEY, JSON.stringify(plan)],
      )
    } else {
      run('DELETE FROM meta WHERE id = ?', [LIBRARY_PLAN_KEY])
    }
  },

  estimateStorage() {
    const usage = dirSize(rootDir)
    const { quota, free } = diskQuota(rootDir)
    return {
      usage,
      quota: quota || 0,
      usageRatio: quota > 0 ? usage / quota : 0,
      free,
      dataPath: rootDir,
    }
  },

  exportBackup() {
    const books = this.listBooks()
    const files = []
    for (const book of books) {
      const buf = readFileBuffer(book.id)
      if (!buf) continue
      files.push({
        id: book.id,
        dataBase64: arrayBufferToBase64(buf),
      })
    }
    return {
      version: BACKUP_VERSION,
      exportedAt: Date.now(),
      settings: this.getSettings(),
      books,
      files,
      libraryStudyPlan: this.getLibraryStudyPlan(),
    }
  },

  importBackup(backup, mode = 'merge') {
    if (!backup || typeof backup !== 'object') {
      throw new Error('Invalid backup file')
    }
    if (!Array.isArray(backup.books) || !Array.isArray(backup.files)) {
      throw new Error('Backup is missing books or files')
    }

    if (mode === 'replace') {
      const ids = queryAll('SELECT id FROM books').map((r) => r.id)
      run('DELETE FROM books')
      for (const id of ids) deleteFileBuffer(id)
    }

    const fileMap = new Map(backup.files.map((f) => [f.id, f.dataBase64]))
    for (const book of backup.books) {
      this.saveBook(normalizeBook(book))
      const b64 = fileMap.get(book.id)
      if (b64) writeFileBuffer(book.id, base64ToBuffer(b64))
    }

    if (backup.settings) {
      this.setSettings(backup.settings)
    }

    if (backup.libraryStudyPlan !== undefined) {
      if (backup.libraryStudyPlan) {
        this.setLibraryStudyPlan(backup.libraryStudyPlan)
      } else if (mode === 'replace') {
        this.setLibraryStudyPlan(null)
      }
    }

    persistNow()
    return backup.books.length
  },

  close() {
    if (persistTimer) {
      clearTimeout(persistTimer)
      persistTimer = null
    }
    if (db) {
      try {
        persistNow()
      } catch {
        // ignore
      }
      db.close()
      db = null
    }
  },
}

module.exports = { store, mergeSettings, normalizeBook, BACKUP_VERSION }
