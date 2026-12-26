import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { readInfoJson } from '@/metadata/info-json'

const readText = (text: string) => readInfoJson(new File([text], 'a.info.json'))
const read = (value: unknown) => readText(JSON.stringify(value))
const readSample = async (name: string) =>
  readText(await readFile(new URL(`../../fixtures/ytdlp/${name}`, import.meta.url), 'utf8'))

const empty = { kind: 'info', heatmap: [], chapters: [], fps: null, storyboardLayouts: [] }

describe('.info.json の読み取り', () => {
  it('使う項目だけを取り出し、不正な区間だけを捨てる', async () => {
    expect(await readSample('sample.info.json')).toEqual({
      kind: 'info',
      heatmap: [
        { start: 0, end: 2, value: 0.2 },
        { start: 2, end: 4, value: 0.1 },
        { start: 4, end: 6, value: 0.15 },
        { start: 6, end: 8, value: 0.1 },
        { start: 8, end: 10, value: 0.2 },
        { start: 10, end: 12, value: 0.4 },
        { start: 12, end: 14, value: 1 },
        { start: 14, end: 16, value: 0.35 },
        { start: 16, end: 18, value: 0.15 },
        { start: 18, end: 21, value: 0.1 },
        { start: 21, end: 24, value: 0.9 },
      ],
      chapters: [
        { start: 0, end: 4, title: 'はじまり' },
        { start: 4, end: 8, title: '準備' },
        { start: 8, end: 12, title: '本編' },
        { start: 12, end: 16, title: '見どころ' },
        { start: 16, end: 22, title: 'まとめ' },
        { start: 22, end: 26, title: '長さの外' },
      ],
      fps: 24,
      storyboardLayouts: [
        {
          urls: [
            'https://example.invalid/hidden/sb/storyboard3_L3/M0.png',
            'https://example.invalid/hidden/sb/storyboard3_L3/M1.png',
          ],
          columns: 3,
          rows: 3,
          fps: 0.5,
        },
        {
          urls: ['https://example.invalid/hidden/sb/M0.png', 'https://example.invalid/hidden/sb/M1.png'],
          columns: 3,
          rows: 2,
          fps: 0.5,
        },
      ],
    })
  })

  it('項目がないことも null のことも、エラーにしない', async () => {
    expect(await read({})).toEqual(empty)
    expect(await readSample('nulls.info.json')).toEqual(empty)
  })

  it('項目の型が違うときは、その項目がないものとする', async () => {
    const value = { heatmap: 'a', chapters: { 0: {} }, fps: '24', formats: 1 }
    expect(await read(value)).toEqual(empty)
  })

  it('BOM が付いていても読める', async () => {
    expect(await readText('\uFEFF{"fps":30}')).toMatchObject({ fps: 30 })
  })

  it.each([
    ['空', ''],
    ['配列', '[]'],
    ['null', 'null'],
    ['文字列', '"a"'],
    ['数', '1'],
  ])('最上位がオブジェクトでなければ読み取れない: %s', async (_, text) => {
    await expect(readText(text)).rejects.toThrow()
  })

  it('JSON として読めなければ読み取れない', async () => {
    await expect(readSample('unreadable.info.json')).rejects.toThrow(SyntaxError)
  })
})

describe('区間の検証', () => {
  const valid = { start_time: 1, end_time: 2 }

  it.each([
    ['開始が負', { start_time: -1 }],
    ['開始がない', { start_time: null }],
    ['開始が文字列', { start_time: '1' }],
    ['終了が開始と同じ', { end_time: 1 }],
    ['終了が開始より前', { end_time: 0.5 }],
    ['終了がない', { end_time: undefined }],
  ])('%sなら、heatmap でもチャプターでも捨てる', async (_, change) => {
    const value = {
      heatmap: [
        { ...valid, value: 0.5, ...change },
        { ...valid, value: 0.5 },
      ],
      chapters: [
        { ...valid, title: '不正', ...change },
        { ...valid, title: '正しい' },
      ],
    }
    expect(await read(value)).toMatchObject({
      heatmap: [{ start: 1, end: 2, value: 0.5 }],
      chapters: [{ start: 1, end: 2, title: '正しい' }],
    })
  })

  it('有限でない時刻と、オブジェクトでない区間を捨てる', async () => {
    const text = '{"heatmap":[{"start_time":0,"end_time":1e999,"value":1},null,1,"a"],"chapters":[null,1,[]]}'
    expect(await readText(text)).toEqual(empty)
  })

  it('heatmap の値は 0〜1 だけを使う', async () => {
    const values = [-0.1, 0, 1, 1.1, null, '1']
    const reading = await read({ heatmap: values.map((value) => ({ ...valid, value })) })
    expect(reading).toMatchObject({ heatmap: [{ value: 0 }, { value: 1 }] })
  })
})

describe('fps の検証', () => {
  it.each([
    ['整数', { fps: 24, vcodec: 'avc1' }, 24],
    ['小数', { fps: 29.97, vcodec: 'vp9' }, 29.97],
    ['ちょうど 1', { fps: 1, vcodec: 'vp9' }, 1],
    ['vcodec がない', { fps: 60 }, 60],
    ['1 未満', { fps: 0.99, vcodec: 'vp9' }, null],
    ['1 以上でも vcodec が none', { fps: 24, vcodec: 'none' }, null],
    ['null', { fps: null, vcodec: 'vp9' }, null],
  ])('%s', async (_, value, fps) => {
    expect(await read(value)).toMatchObject({ fps })
  })

  it('ストーリーボードの間隔は使わない', async () => {
    const reading = await readSample('storyboard-fps.info.json')
    expect(reading).toMatchObject({ fps: null, chapters: [{ title: '全体' }] })
  })
})

describe('ストーリーボードの配置', () => {
  const format = { ext: 'mhtml', columns: 5, rows: 4, fps: 0.2, fragments: [{ url: 'a' }, { url: 'b' }] }

  it('mhtml の形式からだけ取り出す', async () => {
    const reading = await read({ formats: [{ ...format, ext: 'mp4' }, format, null] })
    expect(reading).toMatchObject({
      storyboardLayouts: [{ urls: ['a', 'b'], columns: 5, rows: 4, fps: 0.2 }],
    })
  })

  it.each([
    ['列数が 0', { columns: 0 }],
    ['行数が整数でない', { rows: 1.5 }],
    ['fragments がない', { fragments: null }],
    ['URL がない', { fragments: [{ path: 'a' }] }],
  ])('%sなら、その形式だけを捨てる', async (_, change) => {
    const reading = await read({ formats: [{ ...format, ...change }, format] })
    expect(reading).toMatchObject({ storyboardLayouts: [{ urls: ['a', 'b'] }] })
  })

  it.each([
    ['ない', { fps: undefined }],
    ['null', { fps: null }],
    ['0', { fps: 0 }],
    ['文字列', { fps: '0.2' }],
  ])('fps が%sでも、列数と行数は使う', async (_, change) => {
    const reading = await read({ formats: [{ ...format, ...change }] })
    expect(reading).toMatchObject({
      storyboardLayouts: [{ urls: ['a', 'b'], columns: 5, rows: 4, fps: null }],
    })
  })
})
