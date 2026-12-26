import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Stamps the service worker (public/sw.js) with a hash of every other file in the build, so any change to the app
// changes sw.js and browsers install the new worker. Without it the worker would be byte-identical across deploys.
function stampServiceWorker() {
  let outDir
  return {
    name: 'stamp-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const hash = createHash('sha1')
      const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name)).forEach(entry => {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) return walk(full)
        if (full !== path.join(outDir, 'sw.js')) hash.update(path.relative(outDir, full)).update(fs.readFileSync(full))
      })
      walk(outDir)
      const stamp = hash.digest('hex').slice(0, 10)
      const file = path.join(outDir, 'sw.js')
      const source = fs.readFileSync(file, 'utf8')
      const marker = "const BUILD = '__BUILD__'"
      if (!source.includes(marker)) throw new Error(`stamp-service-worker: ${marker} not found in sw.js`)
      fs.writeFileSync(file, source.replace(marker, `const BUILD = '${stamp}'`))
    },
  }
}

export default defineConfig({
  plugins: [react(), stampServiceWorker()],
  // `npm run dev` serves the frontend on 5173; /api (including the live /api/events stream) goes to the backend.
  server: { proxy: { '/api': 'http://localhost:3000' } },
  preview: { proxy: {} }, // `vite preview` would otherwise inherit it; the tests run preview without a backend
  build: {
    outDir: 'dist'
  }
})
