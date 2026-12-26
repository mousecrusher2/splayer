import { expect, test } from './support'

test('配信物に、使っているソフトウェアのライセンス表記が含まれる', async ({ request }) => {
  const read = async (path: string) => {
    const response = await request.get(path)
    expect(response.ok()).toBe(true)
    return response.text()
  }
  const app = await read('/licenses.md')
  for (const name of ['react', 'react-dom', '@base-ui/react', 'lucide-react', 'class-variance-authority'])
    expect(app).toContain(`## ${name} - `)
  // Worker に埋め込む Mediabunny は、本体の一覧には載らない。
  const worker = await read('/licenses-worker.md')
  expect(worker).toMatch(/## mediabunny - [\d.]+ \(MPL-2\.0\)/)
  expect(worker).toContain('Mozilla Public License Version 2.0')
  const wasm = await read('/licenses-wasm.txt')
  for (const name of ['wasm-bindgen', 'The Rust Standard Library']) expect(wasm).toContain(name)
})
