import { describe, expect, it } from 'vitest'
import { adjacentChapter, chapterAt } from '@/metadata/chapters'

const chapter = (start: number, end: number, title = `${start}`) => ({ start, end, title })
const chapters = [chapter(0, 4), chapter(4, 8), chapter(10, 14.3456789), chapter(14.3456789, 20)]

describe('現在のチャプター', () => {
  it.each([
    [0, '0'],
    [3.99, '0'],
    [4, '4'],
    [9, undefined],
    [10, '10'],
    [19.9, '14.3456789'],
    [20, undefined],
  ])('%s 秒では %s になる', (seconds, title) => {
    expect(chapterAt(chapters, seconds, 30)?.title).toBe(title)
  })

  it.each([
    [20, 20, '14.3456789'],
    [20, 19.9995, '14.3456789'],
    [18, 18, '14.3456789'],
    // yt-dlp は長さを整数の秒で書くため、最後のチャプターは実際の末尾より少し先に終わることがある。
    [20.9, 20.5, '14.3456789'],
    [20.9, 20.9, '14.3456789'],
    [21.1, 20.5, undefined],
    [21.1, 21.1, undefined],
    // 末尾の近くで終わるチャプターがあっても、後から始まるものを優先する。
    [14.5, 14.4, '14.3456789'],
  ])('長さ %s 秒のメディアの %s 秒では %s になる', (duration, seconds, title) => {
    expect(chapterAt(chapters, seconds, duration)?.title).toBe(title)
  })

  it('開始時刻へ移動した位置がわずかに手前へ丸められても、移動先のチャプターになる', () => {
    expect(chapterAt(chapters, 14.345678, 30)?.title).toBe('14.3456789')
  })
})

describe('前後のチャプター', () => {
  it.each([
    [0, 4],
    [3.99, 4],
    [4, 10],
    [9, 10],
    [14.345678, undefined],
    [19, undefined],
  ])('%s 秒の次は %s 秒から始まる', (seconds, start) => {
    expect(adjacentChapter(chapters, seconds, 1)?.start).toBe(start)
  })

  it.each([
    [2.9, undefined],
    [3, 0],
    [6.9, 0],
    [7, 4],
    [12, 4],
    [13, 10],
  ])('%s 秒の前は %s 秒から始まる(3秒未満なら、その前へ戻る)', (seconds, start) => {
    expect(adjacentChapter(chapters, seconds, -1)?.start).toBe(start)
  })
})
