import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createFileId } from '@/input/file-id'

const block = 65536

/** 位置ごとに違う値を並べた中身。 */
const content = (size: number) =>
  Uint8Array.from({ length: size }, (_, index) => (index * 31 + (index >> 8)) & 255)

const file = (bytes: Uint8Array<ArrayBuffer>, name = '動画.mp4', lastModified = 1_700_000_000_123) =>
  new File([bytes], name, { lastModified })

const sha256 = (...parts: Uint8Array[]) => {
  const hash = createHash('sha256')
  for (const part of parts) hash.update(part)
  return hash.digest('hex')
}

/** `offset` の1バイトだけを変えた中身。 */
const changed = (bytes: Uint8Array<ArrayBuffer>, offset: number) => {
  const copy = bytes.slice()
  copy[offset] = (copy[offset] ?? 0) ^ 1
  return copy
}

describe('FileId', () => {
  it('名前、大きさ、更新日時、中身の一部のハッシュを、この順で配列にする', async () => {
    const bytes = content(1000)
    expect(JSON.parse((await createFileId(file(bytes))) ?? '')).toEqual([
      '動画.mp4',
      1000,
      1_700_000_000_123,
      sha256(bytes),
    ])
  })

  it('同じ4条件なら同じ識別子になる', async () => {
    const bytes = content(1000)
    expect(await createFileId(file(bytes))).toBe(await createFileId(file(bytes.slice())))
  })

  it('4条件のどれか1つでも違えば、別のファイルになる', async () => {
    const bytes = content(4 * block)
    const original = await createFileId(file(bytes))
    const others = [
      file(bytes, '動画 (1).mp4'),
      file(content(4 * block + 1)),
      file(bytes, undefined, 1_700_000_000_124),
      file(changed(bytes, 0)),
    ]
    for (const other of others) expect(await createFileId(other)).not.toBe(original)
  })

  it.each([0, 1, 3 * block - 1, 3 * block])('大きさが %i バイトなら、全体を1回だけ読む', async (size) => {
    const bytes = content(size)
    expect(JSON.parse((await createFileId(file(bytes))) ?? '')[3]).toBe(sha256(bytes))
  })

  it.each([3 * block + 1, 3 * block + 2, 5 * block + 7])(
    '大きさが %i バイトなら、先頭、中央、末尾の 64 KiB ずつを読む',
    async (size) => {
      const bytes = content(size)
      const part = (start: number) => bytes.subarray(start, start + block)
      const expected = sha256(part(0), part(Math.floor((size - block) / 2)), part(size - block))
      expect(JSON.parse((await createFileId(file(bytes))) ?? '')[3]).toBe(expected)
    },
  )

  it('照合する範囲の外だけの違いは、同じファイルとみなす', async () => {
    const size = 5 * block
    const bytes = content(size)
    const original = await createFileId(file(bytes))
    const middle = Math.floor((size - block) / 2)
    for (const offset of [block, middle - 1, middle + block, size - block - 1]) {
      expect(await createFileId(file(changed(bytes, offset)))).toBe(original)
    }
    for (const offset of [block - 1, middle, middle + block - 1, size - block, size - 1]) {
      expect(await createFileId(file(changed(bytes, offset)))).not.toBe(original)
    }
  })

  it('読み取れなければ null になる', async () => {
    const unreadable = file(content(10))
    const fail = () => Promise.reject(new DOMException('gone', 'NotReadableError'))
    Object.defineProperty(unreadable, 'arrayBuffer', { value: fail })
    Object.defineProperty(unreadable, 'slice', { value: () => ({ arrayBuffer: fail }) })
    expect(await createFileId(unreadable)).toBeNull()
  })
})
