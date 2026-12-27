import { describe, expect, it } from 'vitest'
import { type Arrange, emptyVideoData, mergeReading, type Reading } from '@/metadata/video-data'
import type { StoryboardSheet, VideoData } from '@/session/types'

const info = (title: string, extra: Partial<VideoData> = {}): Reading => ({
  kind: 'info',
  heatmap: [],
  chapters: [{ start: 0, end: 1, title }],
  fps: null,
  storyboardLayouts: [],
  ...extra,
})

const subtitle = (fileName: string, text: string, lang: string | null = 'ja'): Reading => ({
  kind: 'subtitle',
  fileName,
  lang,
  cues: [{ start: 0, end: 1, text }],
})

const sheet = (url: string, width = 100, height = 100): StoryboardSheet => ({
  blob: new Blob([url]),
  start: 0,
  duration: 10,
  url,
  width,
  height,
})

const thumbnail = (width: number, height: number): Reading => ({
  kind: 'thumbnail',
  blob: new Blob([`${width}x${height}`]),
  width,
  height,
})

/** URL に書いた列数と行数を読む、テスト用の配置の決め方。`?` は決まらないことを表す。 */
const arrangeByUrl: Arrange = (sheets, layouts) => {
  const url = sheets[0]?.url ?? ''
  const layout = layouts.find(({ urls }) => urls.includes(url))
  if (layout)
    return {
      columns: layout.columns,
      rows: layout.rows,
      frameDuration: layout.fps === null ? null : 1 / layout.fps,
    }
  const match = /^(\d+)x(\d+)/.exec(url)
  if (!match) return { columns: null, rows: null, frameDuration: null }
  return { columns: Number(match[1]), rows: Number(match[2]), frameDuration: 1 }
}

/** `[内容, 指定順]` を、読み込みが終わった順に渡す。 */
const merge = (...readings: [Reading, number][]) =>
  readings.reduce(
    (data, [reading, order]) => mergeReading(data, reading, order, arrangeByUrl),
    emptyVideoData,
  )

const texts = (data: VideoData) => data.subtitles.map(({ cues }) => cues[0]?.text)
const boardUrl = (data: VideoData) => data.storyboard?.sheets[0]?.url

describe('.info.json の統合', () => {
  it('後から指定したもので、すべての項目を置き換える', () => {
    const first = info('A', { heatmap: [{ start: 0, end: 1, value: 1 }], fps: 24 })
    const data = merge([first, 0], [info('B'), 1])
    expect(data).toMatchObject({ heatmap: [], chapters: [{ title: 'B' }], fps: null, infoOrder: 1 })
  })

  it('逆の順に読み込めても、後から指定したものが残る', () => {
    expect(merge([info('B'), 1], [info('A'), 0])).toMatchObject({ chapters: [{ title: 'B' }], infoOrder: 1 })
  })

  it('ほかのデータには触れない', () => {
    const data = merge([subtitle('a.ja.vtt', 'A'), 0], [thumbnail(10, 10), 1], [info('B'), 2])
    expect(texts(data)).toEqual(['A'])
    expect(data.thumbnail).toMatchObject({ width: 10 })
  })
})

describe('字幕の統合', () => {
  it('名前の違う字幕をすべて残し、読み込めた順に番号を付ける', () => {
    const data = merge([subtitle('b.en.vtt', 'B'), 1], [subtitle('a.ja.vtt', 'A'), 0])
    expect(data.subtitles).toMatchObject([
      { fileName: 'b.en.vtt', order: 0, inputOrder: 1 },
      { fileName: 'a.ja.vtt', order: 1, inputOrder: 0 },
    ])
  })

  it('A、B の順に指定して B、A の順に読み込めても B が残る(US6-8)', () => {
    const data = merge([subtitle('a.ja.vtt', 'B'), 1], [subtitle('a.ja.vtt', 'A'), 0])
    expect(texts(data)).toEqual(['B'])
  })

  it('B だけが失敗したら A が残る', () => {
    expect(texts(merge([subtitle('a.ja.vtt', 'A'), 0]))).toEqual(['A'])
  })

  it('置き換えても order は変わらず、言語と文は新しくなる', () => {
    const data = merge(
      [subtitle('a.vtt', 'A'), 0],
      [subtitle('b.en.vtt', 'B'), 1],
      [subtitle('a.vtt', 'A2', 'fr'), 2],
    )
    expect(data.subtitles).toMatchObject([
      { fileName: 'a.vtt', lang: 'fr', order: 0, inputOrder: 2, cues: [{ text: 'A2' }] },
      { fileName: 'b.en.vtt', order: 1 },
    ])
  })

  it('拡張子や大文字と小文字の違う名前は、別の字幕として扱う', () => {
    const data = merge(
      [subtitle('a.ja.vtt', 'vtt'), 0],
      [subtitle('a.ja.srt', 'srt'), 1],
      [subtitle('A.ja.vtt', '大文字'), 2],
    )
    expect(texts(data)).toEqual(['vtt', 'srt', '大文字'])
  })
})

describe('サムネイルの統合', () => {
  it.each([
    [thumbnail(100, 100), thumbnail(50, 100)],
    [thumbnail(50, 100), thumbnail(100, 100)],
  ])('読み込めた順によらず、解像度の高いほうを使う', (first, second) => {
    expect(merge([first, 0], [second, 1]).thumbnail).toMatchObject({ width: 100, height: 100 })
  })
})

describe('ストーリーボードの統合', () => {
  const board = (url: string, width?: number, height?: number): Reading => ({
    kind: 'storyboard',
    sheets: [sheet(url, width, height)],
  })

  it('画像の大きさではなく、1場面の画素数で比べる', () => {
    const large = board('10x10', 1000, 1000)
    const fine = board('2x2', 500, 500)
    expect(boardUrl(merge([large, 0], [fine, 1]))).toBe('2x2')
    expect(boardUrl(merge([fine, 0], [large, 1]))).toBe('2x2')
  })

  it('配置の決まっているものを優先する', () => {
    const undecided = board('?', 5000, 5000)
    expect(boardUrl(merge([undecided, 1], [board('10x10'), 0]))).toBe('10x10')
    expect(boardUrl(merge([board('10x10'), 0], [undecided, 1]))).toBe('10x10')
  })

  it('どちらも決まらなければ、後から指定したものを使う', () => {
    expect(boardUrl(merge([board('?A'), 0], [board('?B'), 1]))).toBe('?B')
    expect(boardUrl(merge([board('?B'), 1], [board('?A'), 0]))).toBe('?B')
  })

  it('.info.json を後から加えると、配置を決め直す', () => {
    const layout = { urls: ['?A'], columns: 5, rows: 4, fps: 0.5 }
    const data = merge([board('?A'), 0], [info('', { storyboardLayouts: [layout] }), 1])
    expect(data.storyboard).toMatchObject({ columns: 5, rows: 4, frameDuration: 2, inputOrder: 0 })
  })

  it('.info.json が先でも、その配置を使う', () => {
    const layout = { urls: ['?A'], columns: 5, rows: 4, fps: 0.5 }
    const data = merge([info('', { storyboardLayouts: [layout] }), 0], [board('?A'), 1])
    expect(data.storyboard).toMatchObject({ columns: 5, rows: 4, frameDuration: 2 })
  })
})

describe('実際の配置の決め方との接続(FR-031)', () => {
  const add = (data: VideoData, reading: Reading, order: number) => mergeReading(data, reading, order)
  const url = 'https://example.invalid/storyboard3_L9/M0.jpg'
  const board: Reading = { kind: 'storyboard', sheets: [sheet(url)] }
  const layout = { urls: [url], columns: 3, rows: 2, fps: 0.5 }

  it('.mhtml だけでは決まらない配置を、後から加えた .info.json で決め直す', () => {
    const alone = add(emptyVideoData, board, 0)
    expect(alone.storyboard).toMatchObject({ columns: null, rows: null, frameDuration: null })
    const data = add(alone, info('', { storyboardLayouts: [layout] }), 1)
    expect(data.storyboard).toMatchObject({ columns: 3, rows: 2, frameDuration: 2, inputOrder: 0 })
  })

  it('.info.json がなければ、URL から推定する', () => {
    const guessed: Reading = { kind: 'storyboard', sheets: [sheet('/storyboard3_L3/M0'), sheet('/M1')] }
    expect(add(emptyVideoData, guessed, 0).storyboard).toMatchObject({ columns: 3, rows: 3 })
  })
})
