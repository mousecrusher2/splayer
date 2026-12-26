import { beforeEach, describe, expect, it, vi } from 'vitest'
import { algorithmVersion } from '@/loudness/algorithm'
import { type LoudnessKey, loudnessKey, readLoudness, writeLoudness } from '@/storage/loudness-cache'
import { getRaw, putRaw, resetRecords } from './memory-db'

vi.mock('@/storage/db', () => import('./memory-db'))
beforeEach(resetRecords)

const key = loudnessKeyOf('file', 1, 'opus')
function loudnessKeyOf(fileId: string, index: number, codec: string): LoudnessKey {
  return [fileId, `${index}:${codec}`, algorithmVersion]
}

describe('解析結果の記録', () => {
  it('ファイル、音声、計算方法の版をキーにする', () => {
    expect(loudnessKey('file', { index: 1, codec: 'opus' })).toEqual(['file', '1:opus', algorithmVersion])
  })

  it.each([-14.25, 0, -70, null])('保存した値(%s)を、そのまま読み出す', async (lufs) => {
    await writeLoudness(key, lufs)
    expect(getRaw('loudness', key)).toEqual({ key, lufs })
    expect(await readLoudness(key)).toMatchObject({ lufs })
  })

  it('キーの3要素のどれかが違う記録は使わない', async () => {
    await writeLoudness(key, -14)
    for (const other of [
      loudnessKeyOf('other', 1, 'opus'),
      loudnessKeyOf('file', 0, 'opus'),
      loudnessKeyOf('file', 1, 'aac'),
      ['file', '1:opus', algorithmVersion + 1] satisfies LoudnessKey,
    ]) {
      expect(await readLoudness(other)).toBeNull()
    }
  })

  it.each([
    undefined,
    null,
    'text',
    {},
    { key },
    { key, lufs: undefined },
    { key, lufs: '-14' },
    { key, lufs: Number.NaN },
    { key, lufs: Number.NEGATIVE_INFINITY },
  ])('欠けた記録と、有限数でない値は使わない(%j)', async (record) => {
    putRaw('loudness', key, record)
    expect(await readLoudness(key)).toBeNull()
  })
})
