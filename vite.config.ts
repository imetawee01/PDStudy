import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Serve/copy pdf.js assets + a raw worker (no Vite `/@vite/client` rewrite). */
function pdfjsAssetsPlugin(): Plugin {
  const pdfjsRoot = path.resolve('node_modules/pdfjs-dist')
  const preamblePath = path.resolve('src/lib/pdf.worker.preamble.js')
  const mounts = ['cmaps', 'standard_fonts', 'wasm'] as const

  const contentType = (file: string) => {
    const ext = path.extname(file).toLowerCase()
    const map: Record<string, string> = {
      '.bcmap': 'application/octet-stream',
      '.pfb': 'application/octet-stream',
      '.ttf': 'font/ttf',
      '.otf': 'font/otf',
      '.wasm': 'application/wasm',
      '.js': 'text/javascript',
      '.mjs': 'text/javascript',
    }
    return map[ext] || 'application/octet-stream'
  }

  const patchedWorkerSource = () => {
    const preamble = fs.readFileSync(preamblePath, 'utf8')
    const worker = fs.readFileSync(path.join(pdfjsRoot, 'build/pdf.worker.min.mjs'), 'utf8')
    return `${preamble}\n${worker}`
  }

  const sendWorker = (res: import('node:http').ServerResponse) => {
    res.setHeader('Content-Type', 'text/javascript')
    res.setHeader('Cache-Control', 'public, max-age=60')
    res.end(patchedWorkerSource())
  }

  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next()
        const urlPath = req.url.split('?')[0] ?? ''
        if (urlPath === '/pdfjs/pdf.worker.min.mjs') {
          sendWorker(res)
          return
        }
        for (const dir of mounts) {
          const prefix = `/pdfjs/${dir}/`
          if (!urlPath.startsWith(prefix)) continue
          const rel = decodeURIComponent(urlPath.slice(prefix.length))
          if (!rel || rel.includes('..') || path.isAbsolute(rel)) {
            res.statusCode = 400
            res.end('Bad request')
            return
          }
          const file = path.join(pdfjsRoot, dir, rel)
          if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
            res.statusCode = 404
            res.end('Not found')
            return
          }
          res.setHeader('Content-Type', contentType(file))
          res.setHeader('Cache-Control', 'public, max-age=86400')
          fs.createReadStream(file).pipe(res)
          return
        }
        next()
      })
    },
    closeBundle() {
      const outDir = path.resolve('dist/pdfjs')
      fs.mkdirSync(outDir, { recursive: true })
      for (const dir of mounts) {
        const src = path.join(pdfjsRoot, dir)
        if (!fs.existsSync(src)) continue
        fs.cpSync(src, path.join(outDir, dir), { recursive: true })
      }
      fs.writeFileSync(path.join(outDir, 'pdf.worker.min.mjs'), patchedWorkerSource())
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), pdfjsAssetsPlugin()],
  server: {
    proxy: {
      // Avoid browser CORS when talking to local Ollama during development
      '/ollama': {
        target: 'http://127.0.0.1:11434',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ollama/, ''),
      },
      '/lmstudio': {
        target: 'http://127.0.0.1:1234',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/lmstudio/, ''),
      },
    },
  },
})
