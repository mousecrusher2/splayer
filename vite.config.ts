import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/** `/*` の節に書いた応答ヘッダーを読む。splayer の `_headers` はこの節だけを持つ。 */
function readHeaders(): [string, string][] {
  const lines = readFileSync(fromRoot('./public/_headers'), 'utf8').split(/\r?\n/)
  const headers: [string, string][] = []
  let applies = false
  for (const line of lines) {
    if (line.trim() === '' || line.startsWith('#')) continue
    if (!/^\s/.test(line)) {
      if (line.trim() !== '/*') throw new Error(`_headers の節 ${line} には対応していません`)
      applies = true
      continue
    }
    const separator = line.indexOf(':')
    if (!applies || separator < 0) throw new Error(`_headers の行を読めません: ${line}`)
    headers.push([line.slice(0, separator).trim(), line.slice(separator + 1).trim()])
  }
  return headers
}

/** 配信時と同じ応答ヘッダーを `vite preview` にも付ける(contracts/deployment.md)。 */
function previewHeaders(): Plugin {
  return {
    name: 'splayer:preview-headers',
    configurePreviewServer(server) {
      const headers = readHeaders()
      server.middlewares.use((_request, response, next) => {
        for (const [name, value] of headers) response.setHeader(name, value)
        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [react({ compiler: { logDiagnostics: true } }), tailwindcss(), previewHeaders()],
  resolve: {
    alias: { '@': fromRoot('./src') },
  },
  build: {
    target: 'es2024',
    license: { fileName: 'licenses.md' },
  },
  worker: {
    format: 'es',
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    passWithNoTests: true,
  },
})
