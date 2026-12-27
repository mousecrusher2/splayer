import { describe, expect, it } from 'vitest'
import { acmFormatTag } from '@/loudness/unlisted-codec'

/** 識別子と中身から、EBML の要素を作る。大きさは4バイトで表し、`null` なら不明とする。 */
function element(id: number[], content: number[], size: number | null = content.length): number[] {
  const encoded = size === null ? [0x1f, 0xff, 0xff, 0xff] : [0x10, size >> 16, (size >> 8) & 255, size & 255]
  return [...id, ...encoded, ...content]
}
const header = element([0x1a, 0x45, 0xdf, 0xa3], [])
const padding = (length: number) =>
  element(
    [0xec],
    Array.from({ length }, () => 0),
  )
const trackEntry = (number: number, tag: number) =>
  element(
    [0xae],
    [
      ...element([0xd7], [number]),
      ...element([0x86], [...new TextEncoder().encode('A_MS/ACM')]),
      ...element([0x63, 0xa2], [tag & 255, tag >> 8, 2, 0]),
    ],
  )
const tracks = (...entries: number[][]) => element([0x16, 0x54, 0xae, 0x6b], entries.flat())
const cluster = (size?: null) => element([0x1f, 0x43, 0xb6, 0x75], [0xa3, 0x81, 0x00], size)
const segment = (content: number[], size?: null) => element([0x18, 0x53, 0x80, 0x67], content, size)
const file = (...parts: number[][]) => new Blob([new Uint8Array(parts.flat())])

describe('Matroska の A_MS/ACM の形式番号', () => {
  it('番号の合うトラックの値を読む', async () => {
    const matroska = file(header, segment([...padding(300), ...tracks(trackEntry(1, 6), trackEntry(2, 7))]))
    expect(await acmFormatTag(matroska, 1)).toBe(6)
    expect(await acmFormatTag(matroska, 2)).toBe(7)
    expect(await acmFormatTag(matroska, 3)).toBeNull()
  })

  it('大きさの分からないセグメントと、塊より後ろのトラックの一覧も読む', async () => {
    const matroska = file(header, segment([...cluster(), ...tracks(trackEntry(1, 0x566f))], null))
    expect(await acmFormatTag(matroska, 1)).toBe(0x566f)
  })

  it('見つからないか、途中で切れていれば null にする', async () => {
    expect(await acmFormatTag(file(header, segment(cluster(null), null)), 1)).toBeNull()
    expect(await acmFormatTag(file(header, segment(tracks(trackEntry(1, 6)))).slice(0, -3), 1)).toBeNull()
    expect(await acmFormatTag(new Blob(['これは Matroska ではありません']), 1)).toBeNull()
    expect(await acmFormatTag(new Blob([]), 1)).toBeNull()
  })
})
