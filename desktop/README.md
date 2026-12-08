# PDStudy Desktop

Cross-platform desktop build of PDStudy for **Windows**, **macOS**, and **Linux (Ubuntu)**.

Uses **local HDD storage**:

| What | Where |
|------|--------|
| SQLite database | `<userData>/library/pdstudy.sqlite` |
| Book files (PDF/Word) | `<userData>/library/files/{id}.bin` |
| Settings & study plans | SQLite `meta` table |

Typical data folders:

- **macOS:** `~/Library/Application Support/PDStudy/library/`
- **Windows:** `%APPDATA%/PDStudy/library/`
- **Linux:** `~/.config/PDStudy/library/`

SQLite is bundled with the app (`sql.js` WASM) and the `pdstudy.sqlite` file is created automatically on first launch — no separate database install.

## Backup ↔ web version

Export / Import uses the same **LibraryBackup v1** JSON as the browser app.

- Desktop → Export backup → open the web app → Import backup  
- Web → Export backup → Desktop → Import backup  

Merge or replace is offered on import.

## Develop

```bash
cd desktop
npm install
npm run dev
```

This starts Vite on port `5174` and opens Electron.

## Build installers

```bash
cd desktop
npm install
npm run pack:mac      # .dmg / .zip
npm run pack:win      # NSIS installer + portable .exe
npm run pack:linux    # AppImage + .deb (Ubuntu)
```

Or build for the current platform:

```bash
npm run build
```

Artifacts land in `desktop/release/`.

### Linux (Ubuntu)

```bash
cd desktop
npm install
npm run pack:linux
```

Install the `.deb` or run the AppImage from `release/`.

### Windows

```bash
npm run pack:win
```

Produces an NSIS installer and a portable `.exe` under `release/`.

### macOS

```bash
npm run pack:mac
```

## Architecture

- **Renderer:** shared React UI from `../src` (Vite redirects IndexedDB `libraryDb` → Electron bridge)
- **Main process:** `electron/store.cjs` — SQLite on disk + book files on HDD
- **Preload:** secure IPC bridge as `window.pdstudy`
- **Backup:** identical JSON schema to the web app (version 1)
