# PDStudy

Local PDF / Word study reader with speech, highlights, notes, dictionary, and study plans.

## Web app

```bash
npm install
npm run dev
```

Data is stored in the browser (IndexedDB). Use **Export / Import backup** in the library to move data.

## Desktop app (Windows, macOS, Linux)

See [`desktop/README.md`](desktop/README.md).

```bash
cd desktop
npm install
npm run dev          # development
npm run pack:mac     # or pack:win / pack:linux
```

Desktop stores everything on the local disk:

- SQLite: `…/PDStudy/library/pdstudy.sqlite`
- Files: `…/PDStudy/library/files/`

**Backups are compatible** between the web and desktop apps (same JSON format).
