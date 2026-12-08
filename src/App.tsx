import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import mammoth from 'mammoth'
import { nanoid } from 'nanoid'
import { Toolbar } from './components/Toolbar'
import { PdfViewer } from './components/PdfViewer'
import { WordViewer } from './components/WordViewer'
import { ContextMenu, type SelectionPayload } from './components/ContextMenu'
import { TranslateDialog } from './components/TranslateDialog'
import { LlmSettingsDialog } from './components/LlmSettingsDialog'
import { ExplainAiDialog } from './components/ExplainAiDialog'
import { NotesPanel } from './components/NotesPanel'
import { DictionaryPanel } from './components/DictionaryPanel'
import { CollectLearningDialog } from './components/CollectLearningDialog'
import { StudyPlanOrganizer } from './components/StudyPlanOrganizer'
import { MultiBookStudyPlanOrganizer } from './components/MultiBookStudyPlanOrganizer'
import { QuickActionsPanel } from './components/QuickActionsPanel'
import { HighlightHand } from './components/HighlightHand'
import { RegionHighlighter } from './components/RegionHighlighter'
import { AnnotationPins } from './components/AnnotationPins'
import { Library } from './components/Library'
import { AddBookDialog } from './components/AddBookDialog'
import { EditBookDialog } from './components/EditBookDialog'
import { useSpeech } from './hooks/useSpeech'
import { storage } from './lib/storage'
import {
  applyBookSettings,
  formatBytes,
  libraryDb,
  type BookListItem,
  type BookRecord,
  type LibraryBackup,
  type StorageEstimateInfo,
} from './lib/libraryDb'
import {
  applyWordHighlight,
  capturePdfHighlightRects,
  captureWordViewerRects,
  getSelectedText,
  normalizeSelectedText,
  removeWordHighlightsByMarkIds,
} from './lib/selection'
import { looksLikeBrokenPdfArabic, selectionNeedsPdfOcr } from './lib/arabicText'
import { ocrPdfSelectionRects } from './lib/pdfOcrSelection'
import { detectSourceLang, translateText as translatePhrase } from './lib/translate'
import { buildLearningMarkdown, downloadTextFile } from './lib/learningExport'
import { scrollToAnnotation } from './lib/annotationNav'
import { studyPlanProgress } from './lib/studyPlan'
import { countPdfPages } from './lib/pdfMeta'
import {
  detectCurrentPdfPage,
  detectCurrentWordPage,
  getLiveMilestoneProgress,
} from './lib/readingProgress'
import type {
  DictionaryEntry,
  DocType,
  Highlight,
  LearningCollection,
  LoadedDocument,
  Note,
  ReaderSettings,
  SidePanel,
  StudyPlan,
  MultiBookStudyPlan,
  BookReaderSettings,
} from './types'
import { DEFAULT_QUICK_PANEL, DEFAULT_SETTINGS, HIGHLIGHT_COLORS } from './types'

const LLM_SETTING_KEYS: (keyof ReaderSettings)[] = ['llmBaseUrl', 'llmModel', 'llmProvider']
import './App.css'

type AppView = 'library' | 'reading'

export default function App() {
  const [view, setView] = useState<AppView>('library')
  const [books, setBooks] = useState<BookListItem[]>([])
  const [libraryLoading, setLibraryLoading] = useState(true)
  const [storageInfo, setStorageInfo] = useState<StorageEstimateInfo | null>(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const [showAddBook, setShowAddBook] = useState(false)
  const [editingBook, setEditingBook] = useState<BookListItem | null>(null)

  const [doc, setDoc] = useState<LoadedDocument | null>(null)
  const [activeBook, setActiveBook] = useState<BookRecord | null>(null)
  const [docText, setDocText] = useState('')
  const [globalSettings, setGlobalSettings] = useState<ReaderSettings>(() =>
    storage.getSettingsSync(),
  )
  const [settings, setSettings] = useState<ReaderSettings>(() => storage.getSettingsSync())
  const [settingsReady, setSettingsReady] = useState(false)
  const [notes, setNotes] = useState<Note[]>([])
  const [dictionary, setDictionary] = useState<DictionaryEntry[]>([])
  const [collections, setCollections] = useState<LearningCollection[]>([])
  const [highlights, setHighlights] = useState<Highlight[]>([])
  const [panel, setPanel] = useState<SidePanel>('none')
  const [menu, setMenu] = useState<SelectionPayload | null>(null)
  const [translateText, setTranslateText] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [persistError, setPersistError] = useState('')
  const [hasSelection, setHasSelection] = useState(false)
  const [handActive, setHandActive] = useState(false)
  const [regionActive, setRegionActive] = useState(false)
  const [handColor, setHandColor] = useState<string>(HIGHLIGHT_COLORS[0])
  const [saveStatus, setSaveStatus] = useState('')
  const [focusNoteId, setFocusNoteId] = useState<string | null>(null)
  const [focusDictId, setFocusDictId] = useState<string | null>(null)
  const [showLlmSettings, setShowLlmSettings] = useState(false)
  const [explainText, setExplainText] = useState<string | null>(null)
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set())
  const [selectedDictIds, setSelectedDictIds] = useState<Set<string>>(new Set())
  const [showCollectDialog, setShowCollectDialog] = useState(false)
  const [planBook, setPlanBook] = useState<BookRecord | null>(null)
  const [planPageCount, setPlanPageCount] = useState<number | null>(null)
  const [detectingPlanPages, setDetectingPlanPages] = useState(false)
  const [libraryStudyPlan, setLibraryStudyPlan] = useState<MultiBookStudyPlan | null>(null)
  const [showMultiPlan, setShowMultiPlan] = useState(false)
  const [countingBookId, setCountingBookId] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState<number | null>(null)
  const lastSelectionRef = useRef('')
  const readerRef = useRef<HTMLElement | null>(null)
  const skipNextPersist = useRef(false)

  const speech = useSpeech(
    settings.speechLang,
    settings.voiceGender,
    settings.speechRate,
    settings.voiceURI,
  )

  const refreshLibrary = useCallback(async () => {
    setLibraryLoading(true)
    try {
      const [nextBooks, estimate, multiPlan] = await Promise.all([
        libraryDb.listBooksWithSizes(),
        libraryDb.estimateStorage(),
        libraryDb.getLibraryStudyPlan(),
      ])
      setBooks(nextBooks)
      setStorageInfo(estimate)
      setLibraryStudyPlan(multiPlan)
    } catch (err) {
      setPersistError(err instanceof Error ? err.message : 'Failed to load library')
    } finally {
      setLibraryLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshLibrary()
  }, [refreshLibrary])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const loaded = await storage.getSettings()
        if (!cancelled) {
          setGlobalSettings(loaded)
          setSettings(loaded)
          setSettingsReady(true)
        }
      } catch {
        if (!cancelled) {
          setGlobalSettings(DEFAULT_SETTINGS)
          setSettings(DEFAULT_SETTINGS)
          setSettingsReady(true)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Persist app-wide defaults (also used as template for new books)
  useEffect(() => {
    if (!settingsReady) return
    const timer = window.setTimeout(() => {
      void storage.setSettings(globalSettings).catch((err) => {
        setPersistError(err instanceof Error ? err.message : 'Failed to save settings')
      })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [globalSettings, settingsReady])

  // Persist per-book reader options (size, color, voice, …)
  useEffect(() => {
    if (!settingsReady || view !== 'reading' || !activeBook?.id) return
    const timer = window.setTimeout(() => {
      const bookPatch: BookReaderSettings = {
        fontSize: settings.fontSize,
        fontColor: settings.fontColor,
        voiceGender: settings.voiceGender,
        speechLang: settings.speechLang,
        speechRate: settings.speechRate,
        voiceURI: settings.voiceURI,
        quickPanel: settings.quickPanel,
        translateSource: settings.translateSource,
        translateTarget: settings.translateTarget,
        llmReplyLanguage: settings.llmReplyLanguage,
        llmBaseUrl: settings.llmBaseUrl,
        llmModel: settings.llmModel,
        llmProvider: settings.llmProvider,
      }
      void libraryDb
        .updateBookState(activeBook.id, { settings: bookPatch })
        .then((updated) => {
          if (!updated) return
          setActiveBook((prev) => (prev ? { ...prev, settings: bookPatch } : prev))
          setBooks((prev) =>
            prev.map((b) =>
              b.id === updated.id ? { ...b, settings: bookPatch, updatedAt: updated.updatedAt } : b,
            ),
          )
        })
        .catch((err) => {
          setPersistError(err instanceof Error ? err.message : 'Failed to save book settings')
        })
    }, 350)
    return () => window.clearTimeout(timer)
  }, [settings, settingsReady, view, activeBook?.id])

  const activeBookId = activeBook?.id ?? null
  const repairedNoteIdsRef = useRef<Set<string>>(new Set())

  // Re-read Arabic notes that were saved from a broken PDF text layer
  useEffect(() => {
    if (panel !== 'notes' || doc?.type !== 'pdf' || view !== 'reading') return
    let cancelled = false

    const run = async () => {
      const targets = notes.filter(
        (n) =>
          n.rects?.length &&
          looksLikeBrokenPdfArabic(n.text) &&
          !repairedNoteIdsRef.current.has(n.id),
      )
      if (!targets.length) return

      setSaveStatus('Fixing Arabic notes…')
      const updates = new Map<string, string>()
      for (const note of targets) {
        repairedNoteIdsRef.current.add(note.id)
        const ocr = await ocrPdfSelectionRects(note.rects!)
        if (cancelled) return
        if (ocr && ocr !== note.text) updates.set(note.id, ocr)
      }
      if (updates.size) {
        setNotes((prev) =>
          prev.map((n) =>
            updates.has(n.id)
              ? { ...n, text: updates.get(n.id)!, updatedAt: Date.now() }
              : n,
          ),
        )
      }
      setSaveStatus(updates.size ? 'Arabic notes fixed' : '')
      window.setTimeout(() => setSaveStatus(''), 1600)
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [panel, notes, doc?.type, view])

  // Persist book reading state whenever highlights / notes / dictionary change
  useEffect(() => {
    if (!activeBookId || view !== 'reading') return
    if (skipNextPersist.current) {
      skipNextPersist.current = false
      return
    }

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const updated = await libraryDb.updateBookState(activeBookId, {
            highlights,
            notes,
            dictionary,
            collections,
          })
          if (!updated) return

          // Update library list only — avoid setActiveBook here (it re-triggered this effect)
          setBooks((prev) =>
            prev
              .map((b) =>
                b.id === updated.id ? { ...b, ...updated, fileSize: b.fileSize } : b,
              )
              .sort((a, b) => b.updatedAt - a.updatedAt),
          )
          setPersistError('')
          setSaveStatus('Saved')
          window.setTimeout(() => setSaveStatus(''), 1200)
        } catch (err) {
          setPersistError(err instanceof Error ? err.message : 'Failed to save book')
          setSaveStatus('Save failed')
          window.setTimeout(() => setSaveStatus(''), 2200)
        }
      })()
    }, 400)

    return () => window.clearTimeout(timer)
  }, [highlights, notes, dictionary, collections, activeBookId, view])

  const docHighlights = useMemo(
    () => (doc ? highlights.filter((h) => h.documentId === doc.id) : []),
    [highlights, doc],
  )

  const onTextReady = useCallback((text: string) => setDocText(text), [])

  // Track current page while scrolling (for live milestone progress)
  useEffect(() => {
    if (view !== 'reading' || !doc) {
      setCurrentPage(null)
      return
    }
    const host = readerRef.current
    if (!host) return

    let frame = 0
    const update = () => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => {
        if (doc.type === 'pdf') {
          setCurrentPage(detectCurrentPdfPage(host))
        } else {
          const pages = activeBook?.pageCount || 0
          setCurrentPage(detectCurrentWordPage(host, pages))
        }
      })
    }

    update()
    const t1 = window.setTimeout(update, 400)
    const t2 = window.setTimeout(update, 1200)
    host.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      host.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [view, doc, activeBook?.pageCount, activeBook?.id])

  const liveMilestone = useMemo(
    () =>
      getLiveMilestoneProgress({
        currentPage,
        bookPlan: activeBook?.studyPlan,
        libraryPlan: libraryStudyPlan,
        bookId: activeBook?.id,
      }),
    [currentPage, activeBook?.studyPlan, activeBook?.id, libraryStudyPlan],
  )

  const saveHandHighlights = useCallback((items: Highlight[]) => {
    setHighlights((prev) => [...items, ...prev])
  }, [])

  const saveRegionHighlight = useCallback((item: Highlight) => {
    setHighlights((prev) => [item, ...prev])
  }, [])

  const toggleNoteSelect = (id: string) => {
    setSelectedNoteIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleDictSelect = (id: string) => {
    setSelectedDictIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const clearLearningSelection = () => {
    setSelectedNoteIds(new Set())
    setSelectedDictIds(new Set())
  }

  const confirmCollectLearning = (title: string) => {
    if (!activeBook) return
    const noteIds = [...selectedNoteIds]
    const dictionaryIds = [...selectedDictIds]
    if (!noteIds.length && !dictionaryIds.length) return

    const now = Date.now()
    const collection: LearningCollection = {
      id: nanoid(),
      title,
      createdAt: now,
      updatedAt: now,
      color: HIGHLIGHT_COLORS[Math.floor(Math.random() * HIGHLIGHT_COLORS.length)],
      noteIds,
      dictionaryIds,
    }

    setCollections((prev) => [collection, ...prev])
    clearLearningSelection()
    setShowCollectDialog(false)
    setPanel('notes')

    const markdown = buildLearningMarkdown({
      bookTitle: activeBook.title,
      collection,
      notes,
      dictionary,
    })
    const safeName = title.replace(/[^\w\-]+/g, '_').replace(/_+/g, '_').slice(0, 60) || 'chapter'
    downloadTextFile(`${safeName}.md`, markdown)
  }

  const exportCollection = (id: string) => {
    if (!activeBook) return
    const collection = collections.find((c) => c.id === id)
    if (!collection) return
    const markdown = buildLearningMarkdown({
      bookTitle: activeBook.title,
      collection,
      notes,
      dictionary,
    })
    const safeName = collection.title
      .replace(/[^\w\-]+/g, '_')
      .replace(/_+/g, '_')
      .slice(0, 60)
    downloadTextFile(`${safeName || 'chapter'}.md`, markdown)
  }

  const deleteCollection = (id: string) => {
    setCollections((prev) => prev.filter((c) => c.id !== id))
  }

  const jumpToNote = (note: Note) => {
    const host = readerRef.current
    if (!doc || !host) return
    if (!note.rects?.length && !note.markId) {
      setPersistError('This note has no saved place in the document')
      window.setTimeout(() => setPersistError(''), 2200)
      return
    }
    const ok = scrollToAnnotation(host, doc.type, note)
    if (!ok) {
      setPersistError('Could not find this note in the document yet')
      window.setTimeout(() => setPersistError(''), 2200)
    }
  }

  const openStudyPlan = (book: BookRecord) => {
    setPlanBook(book)
    if (book.pageCount && book.pageCount > 0) {
      setPlanPageCount(book.pageCount)
      setDetectingPlanPages(false)
      return
    }
    setPlanPageCount(null)
    if (book.type !== 'pdf') {
      setDetectingPlanPages(false)
      return
    }
    setDetectingPlanPages(true)
    void (async () => {
      try {
        const data = await libraryDb.getFile(book.id)
        if (!data) return
        const pages = await countPdfPages(data)
        setPlanPageCount(pages)
        await libraryDb.updateBookState(book.id, { pageCount: pages })
        setBooks((prev) =>
          prev.map((b) => (b.id === book.id ? { ...b, pageCount: pages } : b)),
        )
        setActiveBook((prev) => (prev?.id === book.id ? { ...prev, pageCount: pages } : prev))
      } catch {
        setPlanPageCount(null)
      } finally {
        setDetectingPlanPages(false)
      }
    })()
  }

  const countBookPages = async (book: BookRecord) => {
    setCountingBookId(book.id)
    try {
      let pages = 0
      if (book.type === 'pdf') {
        const data = await libraryDb.getFile(book.id)
        if (!data) throw new Error('Book file is missing')
        pages = await countPdfPages(data)
      } else {
        const entered = window.prompt(
          `Enter page count for “${book.title}” (Word files are estimated manually):`,
          book.pageCount ? String(book.pageCount) : '',
        )
        if (entered == null) return
        pages = Math.max(1, Math.round(Number(entered)) || 0)
        if (!pages) throw new Error('Enter a valid page number')
      }
      await libraryDb.updateBookState(book.id, { pageCount: pages })
      setBooks((prev) => prev.map((b) => (b.id === book.id ? { ...b, pageCount: pages } : b)))
      setActiveBook((prev) => (prev?.id === book.id ? { ...prev, pageCount: pages } : prev))
      setPlanBook((prev) => (prev?.id === book.id ? { ...prev, pageCount: pages } : prev))
      if (planBook?.id === book.id) setPlanPageCount(pages)
      setSaveStatus(`${pages} pages`)
      window.setTimeout(() => setSaveStatus(''), 1600)
    } finally {
      setCountingBookId(null)
    }
  }

  const saveLibraryStudyPlan = async (plan: MultiBookStudyPlan | null) => {
    try {
      await libraryDb.setLibraryStudyPlan(plan)
      setLibraryStudyPlan(plan)
      setPersistError('')
    } catch (err) {
      setPersistError(err instanceof Error ? err.message : 'Failed to save multi-book plan')
      throw err
    }
  }

  const saveStudyPlan = async (bookId: string, plan: StudyPlan | null) => {
    try {
      const updated = await libraryDb.updateBookState(bookId, { studyPlan: plan })
      if (!updated) throw new Error('Book not found')
      setBooks((prev) =>
        prev
          .map((b) => (b.id === updated.id ? { ...b, ...updated, fileSize: b.fileSize } : b))
          .sort((a, b) => b.updatedAt - a.updatedAt),
      )
      setActiveBook((prev) => (prev?.id === bookId ? { ...prev, studyPlan: plan } : prev))
      setPlanBook((prev) => (prev?.id === bookId ? { ...prev, studyPlan: plan } : prev))
      setPersistError('')
    } catch (err) {
      setPersistError(err instanceof Error ? err.message : 'Failed to save study plan')
      throw err
    }
  }

  const patchSettings = (patch: Partial<ReaderSettings>) => {
    setSettings((prev) => applyBookSettings(prev, patch))

    const touchesLlmHost = LLM_SETTING_KEYS.some((key) => key in patch)
    if (view !== 'reading' || !activeBook) {
      setGlobalSettings((prev) => applyBookSettings(prev, patch))
      return
    }

    // While reading: options are per-book; keep LLM host prefs also in global defaults
    if (touchesLlmHost) {
      const llmPatch: BookReaderSettings = {}
      if (patch.llmBaseUrl !== undefined) llmPatch.llmBaseUrl = patch.llmBaseUrl
      if (patch.llmModel !== undefined) llmPatch.llmModel = patch.llmModel
      if (patch.llmProvider !== undefined) llmPatch.llmProvider = patch.llmProvider
      setGlobalSettings((prev) => applyBookSettings(prev, llmPatch))
    }
  }

  const goToLibrary = async () => {
    speech.stop()
    setHandActive(false)
    setRegionActive(false)
    setMenu(null)
    setPanel('none')
    if (activeBook) {
      try {
        const bookSettings: BookReaderSettings = {
          fontSize: settings.fontSize,
          fontColor: settings.fontColor,
          voiceGender: settings.voiceGender,
          speechLang: settings.speechLang,
          speechRate: settings.speechRate,
          voiceURI: settings.voiceURI,
          quickPanel: settings.quickPanel,
          translateSource: settings.translateSource,
          translateTarget: settings.translateTarget,
          llmReplyLanguage: settings.llmReplyLanguage,
          llmBaseUrl: settings.llmBaseUrl,
          llmModel: settings.llmModel,
          llmProvider: settings.llmProvider,
        }
        await libraryDb.updateBookState(activeBook.id, {
          highlights,
          notes,
          dictionary,
          collections,
          settings: bookSettings,
        })
      } catch (err) {
        setPersistError(err instanceof Error ? err.message : 'Failed to save before leaving')
      }
    }
    setDoc(null)
    setActiveBook(null)
    setSelectedNoteIds(new Set())
    setSelectedDictIds(new Set())
    setView('library')
    setSettings(globalSettings)
    await refreshLibrary()
  }

  const openBook = async (book: BookRecord) => {
    setLoading(true)
    setLoadError('')
    setPersistError('')
    try {
      const data = await libraryDb.getFile(book.id)
      if (!data) throw new Error('Book file is missing from the library')

      let html: string | undefined
      if (book.type === 'word') {
        const result = await mammoth.convertToHtml({ arrayBuffer: data.slice(0) })
        html = result.value
      }

      skipNextPersist.current = true
      setActiveBook(book)
      setDoc({
        id: book.id,
        name: book.title,
        type: book.type,
        data,
        html,
      })
      setHighlights(book.highlights ?? [])
      setNotes(book.notes ?? [])
      setDictionary(book.dictionary ?? [])
      setCollections(book.collections ?? [])
      setSelectedNoteIds(new Set())
      setSelectedDictIds(new Set())
      setDocText('')
      setPanel('none')
      setHandActive(false)
      setRegionActive(false)
      // Load this book's saved options (size, color, voice, …)
      setSettings(applyBookSettings(globalSettings, book.settings))
      setView('reading')
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to open book')
    } finally {
      setLoading(false)
    }
  }

  const addBookToLibrary = async (payload: {
    title: string
    shelfColor: string
    file: File
    type: DocType
  }) => {
    try {
      const data = await payload.file.arrayBuffer()
      const now = Date.now()
      let pageCount: number | null = null
      if (payload.type === 'pdf') {
        try {
          pageCount = await countPdfPages(data.slice(0))
        } catch {
          pageCount = null
        }
      }
      const book: BookRecord = {
        id: nanoid(),
        title: payload.title,
        shelfColor: payload.shelfColor,
        fileName: payload.file.name,
        type: payload.type,
        createdAt: now,
        updatedAt: now,
        highlights: [],
        notes: [],
        dictionary: [],
        collections: [],
        studyPlan: null,
        pageCount,
        settings: null,
      }
      await libraryDb.saveBook(book, data)
      setPersistError('')
      await refreshLibrary()
      await openBook(book)
    } catch (err) {
      setPersistError(err instanceof Error ? err.message : 'Failed to add book')
      throw err
    }
  }

  const deleteBook = async (book: BookRecord) => {
    if (!window.confirm(`Delete “${book.title}” from your library? This cannot be undone.`)) return
    try {
      await libraryDb.deleteBook(book.id)
      if (activeBook?.id === book.id) {
        setDoc(null)
        setActiveBook(null)
        setView('library')
      }
      await refreshLibrary()
    } catch (err) {
      setPersistError(err instanceof Error ? err.message : 'Failed to delete book')
    }
  }

  const exportLibraryBackup = async () => {
    setBackupBusy(true)
    setPersistError('')
    try {
      const desktop = window.pdstudy
      if (desktop?.dialog.exportBackup) {
        const result = await desktop.dialog.exportBackup()
        if (!result.ok) return
        setSaveStatus(
          `Backup exported (${result.bookCount ?? 0} books, ${result.fileCount ?? 0} files)`,
        )
        window.setTimeout(() => setSaveStatus(''), 2200)
        return
      }

      const backup = await libraryDb.exportBackup()
      const totalBytes = backup.files.reduce((sum, f) => sum + Math.ceil((f.dataBase64.length * 3) / 4), 0)
      if (totalBytes > 80 * 1024 * 1024) {
        const ok = window.confirm(
          `This backup is about ${formatBytes(totalBytes)}. Large backups may be slow or fail in the browser. Continue?`,
        )
        if (!ok) return
      }
      const stamp = new Date().toISOString().slice(0, 10)
      downloadTextFile(`pdstudy-backup-${stamp}.json`, JSON.stringify(backup))
      setSaveStatus('Backup exported')
      window.setTimeout(() => setSaveStatus(''), 1800)
    } catch (err) {
      setPersistError(err instanceof Error ? err.message : 'Failed to export backup')
    } finally {
      setBackupBusy(false)
    }
  }

  const applyImportedBackup = async (backup: LibraryBackup) => {
    const mode = window.confirm(
      'Replace the entire library with this backup?\n\nOK = replace all books\nCancel = merge (keep existing, add/overwrite by id)',
    )
      ? 'replace'
      : 'merge'
    const count = await libraryDb.importBackup(backup, mode)
    if (backup.settings) {
      setGlobalSettings(backup.settings)
      setSettings(backup.settings)
      setSettingsReady(true)
    }
    await refreshLibrary()
    const missing = backup.books.filter(
      (b) => !(backup.files || []).some((f) => f.id === b.id && f.dataBase64),
    ).length
    setSaveStatus(
      missing > 0
        ? `Imported ${count} book${count === 1 ? '' : 's'} · ${missing} missing file${missing === 1 ? '' : 's'} — use Edit → Upload file`
        : `Imported ${count} book${count === 1 ? '' : 's'}`,
    )
    window.setTimeout(() => setSaveStatus(''), 4000)
  }

  const importLibraryBackup = async (file?: File) => {
    setBackupBusy(true)
    setPersistError('')
    try {
      const desktop = window.pdstudy
      if (!file && desktop?.dialog.importBackup) {
        const mode = window.confirm(
          'Replace the entire library with this backup?\n\nOK = replace all books\nCancel = merge (keep existing, add/overwrite by id)',
        )
          ? 'replace'
          : 'merge'
        const result = await desktop.dialog.importBackup(mode)
        if (!result.ok) return
        if (result.settings) {
          setGlobalSettings(result.settings)
          setSettings(result.settings)
          setSettingsReady(true)
        }
        await refreshLibrary()
        const missing = result.missingFileIds?.length ?? 0
        const count = result.count ?? 0
        setSaveStatus(
          missing > 0
            ? `Imported ${count} book${count === 1 ? '' : 's'} · ${missing} missing file${missing === 1 ? '' : 's'} — use Edit → Upload file`
            : `Imported ${count} book${count === 1 ? '' : 's'}`,
        )
        window.setTimeout(() => setSaveStatus(''), 4000)
        return
      }
      if (!file) throw new Error('No backup file selected')
      const text = await file.text()
      const backup = JSON.parse(text) as LibraryBackup
      await applyImportedBackup(backup)
    } catch (err) {
      setPersistError(err instanceof Error ? err.message : 'Failed to import backup')
    } finally {
      setBackupBusy(false)
    }
  }

  const replaceBookFile = async (book: BookRecord, file: File, type: DocType) => {
    const data = await file.arrayBuffer()
    if (!data.byteLength) {
      throw new Error('Selected file is empty')
    }
    if (type === 'pdf') {
      const head = new Uint8Array(data.slice(0, 5))
      const magic = String.fromCharCode(...head)
      if (!magic.startsWith('%PDF')) {
        throw new Error('That file is not a PDF. Choose the original .pdf file.')
      }
    }
    let pageCount: number | null = book.pageCount ?? null
    if (type === 'pdf') {
      try {
        pageCount = await countPdfPages(data.slice(0))
      } catch {
        // Still attach the file; page count can be fixed later with Recount
        pageCount = book.pageCount ?? null
      }
    }
    const next: BookRecord = {
      ...book,
      fileName: file.name,
      type,
      pageCount,
      updatedAt: Date.now(),
    }
    await libraryDb.saveBook(next, data)
    setPersistError('')
    await refreshLibrary()
    setEditingBook(null)
    setSaveStatus(`File attached to “${book.title}”`)
    window.setTimeout(() => setSaveStatus(''), 2200)
    // Open immediately so the reader reloads from the new file on disk
    await openBook(next)
  }

  const snapshotSelection = () => {
    const text = getSelectedText()
    if (text) {
      lastSelectionRef.current = text
      setHasSelection(true)
    } else {
      setHasSelection(false)
    }
    return text
  }

  /** Arabic PDFs often have broken ToUnicode — OCR the painted page instead. */
  const resolveSelectionText = async (layerText: string) => {
    if (doc?.type !== 'pdf' || !selectionNeedsPdfOcr(layerText)) return layerText
    const rects = capturePdfHighlightRects()
    if (!rects.length) return layerText
    setSaveStatus('Reading Arabic text…')
    try {
      const ocr = await ocrPdfSelectionRects(rects)
      return ocr || layerText
    } finally {
      window.setTimeout(() => setSaveStatus(''), 400)
    }
  }

  const openMenuFromSelection = (e: React.MouseEvent) => {
    e.preventDefault()
    const layerText = snapshotSelection() || lastSelectionRef.current
    if (!layerText) {
      setMenu(null)
      return
    }
    const x = e.clientX
    const y = e.clientY
    void (async () => {
      const text = await resolveSelectionText(layerText)
      lastSelectionRef.current = text
      setHasSelection(true)
      setMenu({ text, x, y })
    })()
  }

  const closeMenu = () => setMenu(null)

  const addHighlight = (color: string) => {
    if (!doc || !menu) return
    const markId = nanoid()
    let rects = undefined

    if (doc.type === 'pdf') {
      rects = capturePdfHighlightRects()
    } else {
      applyWordHighlight(color, markId)
    }

    setHighlights((prev) => [
      {
        id: nanoid(),
        documentId: doc.id,
        text: menu.text,
        color,
        createdAt: Date.now(),
        markId: doc.type === 'word' ? markId : undefined,
        rects,
      },
      ...prev,
    ])
    closeMenu()
  }

  const addNote = (color: string) => {
    if (!doc || !menu || !activeBook) return
    const now = Date.now()
    const noteId = nanoid()
    const markId = nanoid()
    const noteText = normalizeSelectedText(menu.text)
    const rects =
      doc.type === 'pdf' ? capturePdfHighlightRects() : captureWordViewerRects()

    // Drop a prior highlight for the same text — the note already creates one
    const duplicateMarkIds = highlights
      .filter(
        (h) =>
          h.documentId === doc.id &&
          normalizeSelectedText(h.text) === noteText,
      )
      .map((h) => h.markId)
      .filter((id): id is string => Boolean(id))
    if (doc.type === 'word' && duplicateMarkIds.length) {
      removeWordHighlightsByMarkIds(duplicateMarkIds)
    }

    if (doc.type === 'word') applyWordHighlight(color, markId, { noteId })

    setHighlights((prev) => [
      {
        id: nanoid(),
        documentId: doc.id,
        text: menu.text,
        color,
        createdAt: now,
        markId: doc.type === 'word' ? markId : undefined,
        rects: rects.length ? rects : undefined,
      },
      ...prev.filter(
        (h) =>
          !(
            h.documentId === doc.id &&
            normalizeSelectedText(h.text) === noteText
          ),
      ),
    ])

    setNotes((prev) => [
      {
        id: noteId,
        documentId: doc.id,
        documentName: activeBook.title,
        text: menu.text,
        color,
        createdAt: now,
        updatedAt: now,
        rects: rects.length ? rects : undefined,
        markId: doc.type === 'word' ? markId : undefined,
      },
      ...prev,
    ])
    closeMenu()
    setFocusNoteId(noteId)
    setPanel('notes')
  }

  const addDictionary = () => {
    if (!doc || !menu) return
    const word = menu.text.trim()
    if (!word) return
    const now = Date.now()
    const entryId = nanoid()
    const markId = nanoid()
    const color = '#A0C4FF'
    const rects =
      doc.type === 'pdf' ? capturePdfHighlightRects() : captureWordViewerRects()
    if (doc.type === 'word') applyWordHighlight(color, markId, { dictionaryId: entryId })

    const source =
      settings.translateSource ||
      detectSourceLang(word, settings.speechLang.slice(0, 2) || 'en')
    const target =
      settings.translateTarget || (source === 'ar' ? 'en' : 'ar')

    setDictionary((prev) => [
      {
        id: entryId,
        word,
        definition: 'Translating…',
        language: `${source} → ${target}`,
        color,
        createdAt: now,
        updatedAt: now,
        documentId: doc.id,
        rects: rects.length ? rects : undefined,
        markId: doc.type === 'word' ? markId : undefined,
      },
      ...prev,
    ])
    closeMenu()
    setFocusDictId(entryId)
    setPanel('dictionary')

    void (async () => {
      try {
        const translated = await translatePhrase(word, target, source)
        setDictionary((prev) =>
          prev.map((e) =>
            e.id === entryId
              ? { ...e, definition: translated, language: `${source} → ${target}`, updatedAt: Date.now() }
              : e,
          ),
        )
      } catch {
        setDictionary((prev) =>
          prev.map((e) =>
            e.id === entryId
              ? {
                  ...e,
                  definition: '',
                  language: `${source} → ${target}`,
                  updatedAt: Date.now(),
                }
              : e,
          ),
        )
      }
    })()
  }

  if (view === 'library' || !doc || !activeBook) {
    return (
      <div className="app-shell">
        <Library
          books={books}
          loading={libraryLoading}
          storageInfo={storageInfo}
          backupBusy={backupBusy}
          libraryStudyPlan={libraryStudyPlan}
          countingBookId={countingBookId}
          onAdd={() => setShowAddBook(true)}
          onOpen={(book) => void openBook(book)}
          onDelete={(book) => void deleteBook(book)}
          onEdit={setEditingBook}
          onPlan={openStudyPlan}
          onCountPages={(book) => void countBookPages(book)}
          onOpenMultiPlan={() => setShowMultiPlan(true)}
          onExportBackup={() => void exportLibraryBackup()}
          onImportBackup={(file) => void importLibraryBackup(file)}
        />
        {showAddBook && (
          <AddBookDialog onClose={() => setShowAddBook(false)} onSave={addBookToLibrary} />
        )}
        {editingBook && (
          <EditBookDialog
            book={editingBook}
            onClose={() => setEditingBook(null)}
            onSave={async (patch) => {
              try {
                await libraryDb.updateBookState(editingBook.id, patch)
                await refreshLibrary()
              } catch (err) {
                setPersistError(err instanceof Error ? err.message : 'Failed to update book')
              }
            }}
            onReplaceFile={async (file, type) => {
              await replaceBookFile(editingBook, file, type)
            }}
          />
        )}
        {planBook && (
          <StudyPlanOrganizer
            bookTitle={planBook.title}
            plan={planBook.studyPlan}
            settings={settings}
            suggestedPageCount={planPageCount ?? planBook.pageCount ?? null}
            detectingPages={detectingPlanPages}
            onClose={() => setPlanBook(null)}
            onSave={(plan) => saveStudyPlan(planBook.id, plan)}
            onOpenLlmSettings={() => {
              setPlanBook(null)
              setShowLlmSettings(true)
            }}
          />
        )}
        {showMultiPlan && (
          <MultiBookStudyPlanOrganizer
            books={books}
            plan={libraryStudyPlan}
            settings={settings}
            onClose={() => setShowMultiPlan(false)}
            onSave={saveLibraryStudyPlan}
            onCountPages={countBookPages}
            onOpenLlmSettings={() => {
              setShowMultiPlan(false)
              setShowLlmSettings(true)
            }}
          />
        )}
        {showLlmSettings && (
          <LlmSettingsDialog
            settings={settings}
            onClose={() => setShowLlmSettings(false)}
            onSettings={patchSettings}
          />
        )}
        {loading && <div className="toast">Opening book…</div>}
        {backupBusy && <div className="toast">Working on backup…</div>}
        {saveStatus && view === 'library' && !backupBusy && (
          <div className="toast">{saveStatus}</div>
        )}
        {loadError && <div className="toast error">{loadError}</div>}
        {persistError && <div className="toast error">{persistError}</div>}
      </div>
    )
  }

  const activePlanProgress = studyPlanProgress(activeBook.studyPlan)

  return (
    <div className="app-shell reading">
      <Toolbar
        fileName={activeBook.title}
        settings={settings}
        speaking={speech.speaking}
        voiceName={speech.selectedVoiceName}
        voicesForLang={speech.voicesForLang}
        panel={panel}
        noteCount={notes.length}
        dictCount={dictionary.length}
        onSettings={patchSettings}
        onSpeakDocument={() => speech.speak(docText)}
        onStop={speech.stop}
        onPanel={setPanel}
        onUploadNew={() => void goToLibrary()}
        libraryLabel
        saveStatus={saveStatus}
        shelfColor={activeBook.shelfColor}
        onOpenLlmSettings={() => setShowLlmSettings(true)}
        onOpenStudyPlan={() => openStudyPlan(activeBook)}
        studyPlanProgressLabel={
          activeBook.studyPlan
            ? `${activePlanProgress.done}/${activePlanProgress.total}`
            : undefined
        }
        pageCount={activeBook.pageCount}
        colorForWordOnly={doc.type === 'pdf'}
      />

      <QuickActionsPanel
        layout={settings.quickPanel ?? DEFAULT_QUICK_PANEL}
        speaking={speech.speaking}
        speechRate={settings.speechRate}
        noteCount={notes.length}
        dictCount={dictionary.length}
        panel={panel}
        hasSelection={hasSelection || Boolean(menu?.text)}
        onLayoutChange={(quickPanel) => patchSettings({ quickPanel })}
        onRead={() => speech.speak(lastSelectionRef.current || docText)}
        onStop={speech.stop}
        onRepeat={speech.repeat}
        onTranslate={() => {
          const text = lastSelectionRef.current || getSelectedText()
          if (text) setTranslateText(text)
        }}
        onSearch={() => {
          const text = lastSelectionRef.current || getSelectedText()
          if (!text) return
          window.open(
            `https://www.google.com/search?q=${encodeURIComponent(text)}`,
            '_blank',
            'noopener,noreferrer',
          )
        }}
        onPanel={setPanel}
        onRateChange={(speechRate) => patchSettings({ speechRate })}
        onUploadNew={() => void goToLibrary()}
        handActive={handActive}
        onToggleHand={() => {
          setRegionActive(false)
          setHandActive((v) => !v)
        }}
        regionActive={regionActive}
        onToggleRegion={
          doc.type === 'pdf'
            ? () => {
                setHandActive(false)
                setRegionActive((v) => !v)
              }
            : undefined
        }
        libraryMode
        milestoneProgress={liveMilestone}
        onOpenStudyPlan={() => openStudyPlan(activeBook)}
      />

      <HighlightHand
        active={handActive}
        documentId={doc.id}
        docType={doc.type}
        readerRef={readerRef}
        color={handColor}
        onColorChange={setHandColor}
        onSave={saveHandHighlights}
        onDeactivate={() => setHandActive(false)}
      />

      <RegionHighlighter
        active={regionActive && doc.type === 'pdf'}
        documentId={doc.id}
        readerRef={readerRef}
        color={handColor}
        onColorChange={setHandColor}
        onSave={saveRegionHighlight}
        onDeactivate={() => setRegionActive(false)}
      />

      <div className="workspace">
        <main
          ref={readerRef}
          className={`reader-pane ${handActive ? 'hand-mode' : ''} ${regionActive ? 'region-mode' : ''}`}
          onMouseUp={handActive || regionActive ? undefined : snapshotSelection}
          onKeyUp={snapshotSelection}
          onContextMenu={
            handActive || regionActive ? (e) => e.preventDefault() : openMenuFromSelection
          }
        >
          {doc.type === 'pdf' ? (
            <PdfViewer
              data={doc.data}
              settings={settings}
              highlights={docHighlights}
              onTextReady={onTextReady}
            />
          ) : (
            <WordViewer
              html={doc.html ?? ''}
              settings={settings}
              highlights={docHighlights}
              onTextReady={onTextReady}
            />
          )}
          <AnnotationPins
            docType={doc.type}
            notes={notes}
            dictionary={dictionary}
            readerRef={readerRef}
            onOpenNote={(id) => {
              setFocusDictId(null)
              setFocusNoteId(id)
              setPanel('notes')
            }}
            onOpenDictionary={(id) => {
              setFocusNoteId(null)
              setFocusDictId(id)
              setPanel('dictionary')
            }}
          />
        </main>

        {panel === 'notes' && (
          <NotesPanel
            notes={notes}
            dictionary={dictionary}
            collections={collections}
            selectedNoteIds={selectedNoteIds}
            selectedDictIds={selectedDictIds}
            focusId={focusNoteId}
            onToggleNoteSelect={toggleNoteSelect}
            onToggleDictSelect={toggleDictSelect}
            onClearSelection={clearLearningSelection}
            onCollect={() => setShowCollectDialog(true)}
            onUpdate={(id, text) =>
              setNotes((prev) =>
                prev.map((n) => (n.id === id ? { ...n, text, updatedAt: Date.now() } : n)),
              )
            }
            onDelete={(id) => {
              setNotes((prev) => prev.filter((n) => n.id !== id))
              setCollections((prev) =>
                prev.map((c) => ({ ...c, noteIds: c.noteIds.filter((nid) => nid !== id) })),
              )
              setSelectedNoteIds((prev) => {
                const next = new Set(prev)
                next.delete(id)
                return next
              })
            }}
            onDeleteCollection={deleteCollection}
            onExportCollection={exportCollection}
            onJumpToNote={jumpToNote}
            onClose={() => {
              setPanel('none')
              setFocusNoteId(null)
            }}
            onFocusHandled={() => setFocusNoteId(null)}
          />
        )}

        {panel === 'dictionary' && (
          <DictionaryPanel
            entries={dictionary}
            collections={collections}
            selectedDictIds={selectedDictIds}
            focusId={focusDictId}
            onToggleSelect={toggleDictSelect}
            onCollect={() => setShowCollectDialog(true)}
            onUpdate={(id, patch) =>
              setDictionary((prev) =>
                prev.map((e) => (e.id === id ? { ...e, ...patch, updatedAt: Date.now() } : e)),
              )
            }
            onDelete={(id) => {
              setDictionary((prev) => prev.filter((e) => e.id !== id))
              setCollections((prev) =>
                prev.map((c) => ({
                  ...c,
                  dictionaryIds: c.dictionaryIds.filter((did) => did !== id),
                })),
              )
              setSelectedDictIds((prev) => {
                const next = new Set(prev)
                next.delete(id)
                return next
              })
            }}
            onClose={() => {
              setPanel('none')
              setFocusDictId(null)
            }}
            onSpeak={speech.speak}
            onFocusHandled={() => setFocusDictId(null)}
          />
        )}
      </div>

      {showCollectDialog && (
        <CollectLearningDialog
          defaultTitle={`Chapter learning — ${new Date().toLocaleDateString()}`}
          noteCount={selectedNoteIds.size}
          dictionaryCount={selectedDictIds.size}
          onClose={() => setShowCollectDialog(false)}
          onConfirm={confirmCollectLearning}
        />
      )}

      {menu && (
        <ContextMenu
          payload={menu}
          onCopy={() => {
            void (async () => {
              try {
                await navigator.clipboard.writeText(menu.text)
                setSaveStatus('Copied')
                window.setTimeout(() => setSaveStatus(''), 1200)
              } catch {
                setPersistError('Could not copy to clipboard')
              }
              closeMenu()
            })()
          }}
          onRead={() => {
            speech.speak(menu.text)
            closeMenu()
          }}
          onTranslate={() => {
            setTranslateText(menu.text)
            closeMenu()
          }}
          onSearch={() => {
            window.open(
              `https://www.google.com/search?q=${encodeURIComponent(menu.text)}`,
              '_blank',
              'noopener,noreferrer',
            )
            closeMenu()
          }}
          onRepeat={() => {
            speech.repeat()
            closeMenu()
          }}
          onHighlight={addHighlight}
          onNote={addNote}
          onDictionary={addDictionary}
          onExplainAi={() => {
            setExplainText(menu.text)
            closeMenu()
          }}
          onClose={closeMenu}
        />
      )}

      {translateText && (
        <TranslateDialog
          text={translateText}
          onClose={() => setTranslateText(null)}
          onSpeak={(text, lang) => speech.speak(text, { lang })}
          sourceLang={settings.translateSource}
          targetLang={settings.translateTarget}
          onLangChange={patchSettings}
        />
      )}

      {showLlmSettings && (
        <LlmSettingsDialog
          settings={settings}
          onClose={() => setShowLlmSettings(false)}
          onSettings={patchSettings}
        />
      )}

      {planBook && (
        <StudyPlanOrganizer
          bookTitle={planBook.title}
          plan={planBook.studyPlan}
          settings={settings}
          suggestedPageCount={planPageCount}
          detectingPages={detectingPlanPages}
          onClose={() => setPlanBook(null)}
          onSave={(plan) => saveStudyPlan(planBook.id, plan)}
          onOpenLlmSettings={() => {
            setPlanBook(null)
            setShowLlmSettings(true)
          }}
        />
      )}

      {explainText && (
        <ExplainAiDialog
          text={explainText}
          settings={settings}
          onClose={() => setExplainText(null)}
          onOpenSettings={() => {
            setExplainText(null)
            setShowLlmSettings(true)
          }}
          onSaveNote={(conversationText, sourceText) => {
            if (!doc || !activeBook) return
            const now = Date.now()
            const noteId = nanoid()
            const color = '#CAFFBF'
            setNotes((prev) => [
              {
                id: noteId,
                documentId: doc.id,
                documentName: activeBook.title,
                text: conversationText || `AI study chat\n\nSource:\n${sourceText}`,
                color,
                createdAt: now,
                updatedAt: now,
              },
              ...prev,
            ])
            setFocusNoteId(noteId)
            setPanel('notes')
          }}
        />
      )}

      {persistError && <div className="toast error">{persistError}</div>}
    </div>
  )
}
