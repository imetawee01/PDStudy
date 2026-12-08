const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('pdstudy', {
  platform: process.platform,
  isDesktop: true,
  getDataPath: () => ipcRenderer.invoke('app:getDataPath'),
  library: {
    listBooks: () => ipcRenderer.invoke('library:listBooks'),
    listBooksWithSizes: () => ipcRenderer.invoke('library:listBooksWithSizes'),
    getBook: (id) => ipcRenderer.invoke('library:getBook', id),
    getFile: (id) => ipcRenderer.invoke('library:getFile', id),
    getFileSize: (id) => ipcRenderer.invoke('library:getFileSize', id),
    saveBook: (book, data) => ipcRenderer.invoke('library:saveBook', book, data),
    updateBookState: (id, patch) => ipcRenderer.invoke('library:updateBookState', id, patch),
    deleteBook: (id) => ipcRenderer.invoke('library:deleteBook', id),
    getSettings: () => ipcRenderer.invoke('library:getSettings'),
    setSettings: (settings) => ipcRenderer.invoke('library:setSettings', settings),
    getLibraryStudyPlan: () => ipcRenderer.invoke('library:getLibraryStudyPlan'),
    setLibraryStudyPlan: (plan) => ipcRenderer.invoke('library:setLibraryStudyPlan', plan),
    estimateStorage: () => ipcRenderer.invoke('library:estimateStorage'),
    exportBackup: () => ipcRenderer.invoke('library:exportBackup'),
    importBackup: (backup, mode) => ipcRenderer.invoke('library:importBackup', backup, mode),
  },
  dialog: {
    exportBackup: () => ipcRenderer.invoke('dialog:exportBackup'),
    importBackup: (mode) => ipcRenderer.invoke('dialog:importBackup', mode),
    saveBackup: (backup) => ipcRenderer.invoke('dialog:saveBackup', backup),
    openBackup: () => ipcRenderer.invoke('dialog:openBackup'),
  },
})
