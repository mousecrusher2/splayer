import { describe, expect, it } from 'vitest'
import { selectSubtitle } from '@/metadata/subtitles/select'
import { emptyVideoData, mergeReading } from '@/metadata/video-data'
import type { SubtitleTrack } from '@/session/types'

const track = (fileName: string, lang: string | null, order: number): SubtitleTrack => ({
  fileName,
  lang,
  cues: [],
  order,
  inputOrder: order,
})

const none = { selectedSubtitle: null, captionLang: null }

describe('表示する字幕の決め方', () => {
  const tracks = [
    track('a.fr.vtt', 'fr', 0),
    track('a.en-GB.vtt', 'en-GB', 1),
    track('a.en-US.vtt', 'en-US', 2),
    track('a.ja.vtt', 'ja', 3),
  ]
  const select = (options: Partial<Parameters<typeof selectSubtitle>[1]>, from = tracks) =>
    selectSubtitle(from, { ...none, ...options })?.fileName ?? null

  it('字幕がなければ何も選ばない', () => {
    expect(select({ selectedSubtitle: 'a.ja.vtt', captionLang: 'ja' }, [])).toBeNull()
  })

  it('1. この動画で利用者が選んだ字幕を、希望言語より優先する', () => {
    expect(select({ selectedSubtitle: 'a.fr.vtt', captionLang: 'ja' })).toBe('a.fr.vtt')
  })

  it('1. 選んだ字幕は、大文字と小文字も含めた名前の完全一致で探す', () => {
    expect(select({ selectedSubtitle: 'A.fr.vtt', captionLang: 'ja' })).toBe('a.ja.vtt')
  })

  it('2. 言語タグの完全な一致を、order の小さい主言語だけの一致より優先する', () => {
    expect(select({ captionLang: 'en-US' })).toBe('a.en-US.vtt')
  })

  it.each([['en'], ['en-AU']])('3. 完全に一致する字幕がなければ、主言語の一致で選ぶ(%s)', (captionLang) => {
    expect(select({ captionLang })).toBe('a.en-GB.vtt')
  })

  it('3. 主言語は、前方の文字の一致ではなくタグの先頭の部分で比べる', () => {
    expect(
      select({ captionLang: 'fr' }, [track('a.fil.vtt', 'fil', 0), track('a.fr-CA.vtt', 'fr-CA', 1)]),
    ).toBe('a.fr-CA.vtt')
    expect(select({ captionLang: 'fi' }, [track('a.fr.vtt', 'fr', 0), track('a.fil.vtt', 'fil', 1)])).toBe(
      'a.fr.vtt',
    )
  })

  it.each([['de'], [null]])(
    '4. 希望言語の字幕がなければ、order が最も小さいものを選ぶ(%s)',
    (captionLang) => {
      expect(select({ captionLang })).toBe('a.fr.vtt')
    },
  )

  it('4. 希望言語がないとき、言語不明の字幕を優先しない', () => {
    expect(select({}, [track('a.en.vtt', 'en', 0), track('a.vtt', null, 1)])).toBe('a.en.vtt')
  })

  it('同じ段階に複数あれば、並びによらず order の小さいものを選ぶ', () => {
    const same = [track('a.ja.srt', 'ja', 2), track('a.ja.vtt', 'ja', 1), track('a.en.vtt', 'en', 3)]
    expect(select({ captionLang: 'ja' }, same)).toBe('a.ja.vtt')
    expect(select({ captionLang: 'ja-JP' }, same)).toBe('a.ja.vtt')
    expect(select({}, same)).toBe('a.ja.vtt')
  })

  it('言語不明の字幕も、選んだときと一時表示では使う', () => {
    const unknown = [track('a.vtt', null, 0), track('a.ja.vtt', 'ja', 1)]
    expect(select({ selectedSubtitle: 'a.vtt', captionLang: 'ja' }, unknown)).toBe('a.vtt')
    expect(select({ captionLang: 'en' }, unknown)).toBe('a.vtt')
  })
})

describe('一時表示と希望言語', () => {
  it('一時表示の後でも、次の動画では希望言語の字幕を選ぶ(US6-5、US6-6)', () => {
    const options = Object.freeze({ selectedSubtitle: null, captionLang: 'ja' })
    const first = [track('a.en.vtt', 'en', 0), track('a.fr.vtt', 'fr', 1)]
    expect(selectSubtitle(first, options)?.fileName).toBe('a.en.vtt')
    const second = [track('b.en.vtt', 'en', 0), track('b.ja.vtt', 'ja', 1)]
    expect(selectSubtitle(second, options)?.fileName).toBe('b.ja.vtt')
  })
})

describe('同名の置き換え', () => {
  const add = (
    data: typeof emptyVideoData,
    fileName: string,
    lang: string,
    text: string,
    inputOrder: number,
  ) =>
    mergeReading(data, { kind: 'subtitle', fileName, lang, cues: [{ start: 0, end: 1, text }] }, inputOrder)
  const before = add(add(emptyVideoData, 'a.en.vtt', 'en', '英語', 0), 'a.fr.vtt', 'fr', '仏語', 1)

  it.each([
    ['選んだ字幕', { selectedSubtitle: 'a.fr.vtt', captionLang: 'fr' }, 'a.fr.vtt'],
    ['一時表示の字幕', { selectedSubtitle: null, captionLang: 'ja' }, 'a.en.vtt'],
  ])('%sが置き換わっても、対象は変わらず新しい文になる', (_, options, fileName) => {
    expect(selectSubtitle(before.subtitles, options)?.fileName).toBe(fileName)
    const after = add(before, fileName, fileName.slice(2, 4), '修正版', 2)
    expect(selectSubtitle(after.subtitles, options)).toMatchObject({ fileName, cues: [{ text: '修正版' }] })
  })
})
