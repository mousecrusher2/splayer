import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('licenses-wasm.txt は、使っているクレートの版と一致する', () => {
  const lock = readFileSync('Cargo.lock', 'utf8')
  const listed = readFileSync('public/licenses-wasm.txt', 'utf8').matchAll(/^([\w-]+) (\d+\.\d+\.\d+) \(/gm)
  const versions = [...listed].map(([, name, version]) => ({ name, version }))
  // WASM に入るもの。`cargo tree --target wasm32-unknown-unknown -e normal,no-proc-macro` で確かめられる。
  expect(versions.map(({ name }) => name)).toEqual([
    'wasm-bindgen',
    'wasm-bindgen-shared',
    'cfg-if',
    'unicode-ident',
  ])
  for (const { name, version } of versions)
    expect(lock).toContain(`name = "${name}"\nversion = "${version}"\n`)
})
