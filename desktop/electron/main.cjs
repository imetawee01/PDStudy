const { app, BrowserWindow, ipcMain, shell, dialog, protocol, net } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const { store } = require('./store.cjs')

// Must run before app ready — lets pdf.js workers fetch WASM/cmaps same-origin
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'pdstudy',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      bypassCSP: true,
    },
  },
])

// Stable cross-platform data folder: …/PDStudy/library/
app.setPath('userData', path.join(app.getPath('appData'), 'PDStudy'))

const isDev = !app.isPackaged
let mainWindow = null

function distRoot() {
  return path.join(__dirname, '..', 'dist')
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: 'PDStudy',
    backgroundColor: '#0f241c',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  if (isDev) {
    mainWindow.loadURL('http://127.0.0.1:5174')
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  } else {
    // Custom scheme so Workers can fetch wasm/cmaps (file:// + blob workers cannot)
    mainWindow.loadURL('pdstudy://app/index.html')
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function bufferToUint8Array(buf) {
  if (!buf) return undefined
  return new Uint8Array(buf)
}

function registerIpc() {
  ipcMain.handle('app:getDataPath', () => store.getPaths())

  ipcMain.handle('library:listBooks', () => store.listBooks())
  ipcMain.handle('library:listBooksWithSizes', () => store.listBooksWithSizes())
  ipcMain.handle('library:getBook', (_e, id) => store.getBook(id))
  ipcMain.handle('library:getFile', (_e, id) => {
    const buf = store.getFile(id)
    return bufferToUint8Array(buf)
  })
  ipcMain.handle('library:getFileSize', (_e, id) => store.getFileSize(id))
  ipcMain.handle('library:saveBook', (_e, book, data) => {
    store.saveBook(book, data)
  })
  ipcMain.handle('library:updateBookState', (_e, id, patch) => store.updateBookState(id, patch))
  ipcMain.handle('library:deleteBook', (_e, id) => {
    store.deleteBook(id)
  })
  ipcMain.handle('library:getSettings', () => store.getSettings())
  ipcMain.handle('library:setSettings', (_e, settings) => {
    store.setSettings(settings)
  })
  ipcMain.handle('library:getLibraryStudyPlan', () => store.getLibraryStudyPlan())
  ipcMain.handle('library:setLibraryStudyPlan', (_e, plan) => {
    store.setLibraryStudyPlan(plan)
  })
  ipcMain.handle('library:estimateStorage', () => store.estimateStorage())
  ipcMain.handle('library:exportBackup', () => store.exportBackup())
  ipcMain.handle('library:importBackup', (_e, backup, mode) => store.importBackup(backup, mode))

  ipcMain.handle('dialog:exportBackup', async () => {
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Export PDStudy backup',
      defaultPath: `pdstudy-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'PDStudy Backup', extensions: ['json'] }],
    })
    if (canceled || !filePath) return { ok: false }
    const backup = store.exportBackup()
    fs.writeFileSync(filePath, JSON.stringify(backup), 'utf8')
    return {
      ok: true,
      filePath,
      bookCount: backup.books.length,
      fileCount: backup.files.length,
    }
  })

  ipcMain.handle('dialog:importBackup', async (_e, mode) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'Restore PDStudy backup',
      properties: ['openFile'],
      filters: [{ name: 'PDStudy Backup', extensions: ['json'] }],
    })
    if (canceled || !filePaths?.[0]) return { ok: false }
    const raw = fs.readFileSync(filePaths[0], 'utf8')
    const backup = JSON.parse(raw)
    const count = store.importBackup(backup, mode === 'replace' ? 'replace' : 'merge')
    return {
      ok: true,
      filePath: filePaths[0],
      count,
      withFiles: backup.files?.length ?? 0,
      settings: backup.settings ?? null,
      missingFileIds: (backup.books || [])
        .filter((b) => !(backup.files || []).some((f) => f.id === b.id && f.dataBase64))
        .map((b) => b.id),
    }
  })

  ipcMain.handle('dialog:saveBackup', async (_e, backup) => {
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Export PDStudy backup',
      defaultPath: `pdstudy-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'PDStudy Backup', extensions: ['json'] }],
    })
    if (canceled || !filePath) return { ok: false }
    fs.writeFileSync(filePath, JSON.stringify(backup), 'utf8')
    return { ok: true, filePath }
  })

  ipcMain.handle('dialog:openBackup', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'Restore PDStudy backup',
      properties: ['openFile'],
      filters: [{ name: 'PDStudy Backup', extensions: ['json'] }],
    })
    if (canceled || !filePaths?.[0]) return { ok: false }
    const raw = fs.readFileSync(filePaths[0], 'utf8')
    const backup = JSON.parse(raw)
    return { ok: true, backup, filePath: filePaths[0] }
  })
}

function registerAppProtocol() {
  protocol.handle('pdstudy', (request) => {
    try {
      const parsed = new URL(request.url)
      let rel = decodeURIComponent(parsed.pathname || '/')
      // pdstudy://app/index.html → host=app, pathname=/index.html
      if (rel.startsWith('/')) rel = rel.slice(1)
      if (!rel || rel.endsWith('/')) rel = `${rel}index.html`
      // Prevent path escape
      const root = distRoot()
      const filePath = path.normalize(path.join(root, rel))
      if (!filePath.startsWith(root)) {
        return new Response('Forbidden', { status: 403 })
      }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        return new Response(`Not found: ${rel}`, { status: 404 })
      }
      return net.fetch(pathToFileURL(filePath).href)
    } catch (err) {
      console.error('[PDStudy] protocol error', err)
      return new Response('Protocol error', { status: 500 })
    }
  })
}

app.whenReady().then(async () => {
  registerAppProtocol()
  const paths = await store.init(app.getPath('userData'))
  console.log('[PDStudy] SQLite library ready at', paths.dbPath)
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  store.close()
})
