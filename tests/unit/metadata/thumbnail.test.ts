import { afterEach, expect, it, vi } from 'vitest'
import { readThumbnail } from '@/metadata/thumbnail'

afterEach(() => vi.unstubAllGlobals())

it('復号した画像の画素数を添え、ファイルをそのまま使う', async () => {
  // 本物と同じく、閉じた後の大きさは 0 になる。
  const bitmap = {
    width: 480,
    height: 270,
    close: vi.fn(() => Object.assign(bitmap, { width: 0, height: 0 })),
  }
  vi.stubGlobal('createImageBitmap', async () => bitmap)
  const file = new File(['image'], 'a.webp')
  const reading = await readThumbnail(file)
  expect(reading).toEqual({ kind: 'thumbnail', blob: file, width: 480, height: 270 })
  expect(reading).toHaveProperty('blob', file)
  expect(bitmap.close).toHaveBeenCalledOnce()
})

it('復号できなければ読み取れない', async () => {
  const error = new DOMException('復号できない', 'InvalidStateError')
  vi.stubGlobal('createImageBitmap', () => Promise.reject(error))
  await expect(readThumbnail(new File(['broken'], 'a.jpg'))).rejects.toBe(error)
})
