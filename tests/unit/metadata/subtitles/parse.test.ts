// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readSubtitle } from '@/metadata/subtitles'
import { languageFromFileName, parseLanguageTag, primaryLanguage } from '@/metadata/subtitles/language'
import type { Cue } from '@/session/types'

const read = async (file: File) => {
  const reading = await readSubtitle(file)
  if (reading.kind !== 'subtitle') throw new Error(`字幕ではありません: ${reading.kind}`)
  return reading
}
const readText = (fileName: string, text: string) => read(new File([text], fileName))
const readSample = (path: string) =>
  read(new File([readFileSync(`tests/fixtures/ytdlp/subtitles/${path}`)], basename(path)))

const cuesOf = async (fileName: string, text: string) => (await readText(fileName, text)).cues
const xml = (body: string) => `<?xml version="1.0" encoding="utf-8" ?>${body}`

/** `tests/fixtures/ytdlp/subtitles/README.md` の「同じ内容の7形式」。 */
const expected: readonly Cue[] = [
  { start: 1, end: 5, text: '今日は「A & B」を見ます' },
  { start: 3, end: 7, text: `Tom's "cat" <3` },
  { start: 5, end: 9, text: '3行目の字幕' },
  { start: 11, end: 14, text: '上の行\n下の行' },
  { start: 15, end: 17.5, text: '「<」は「&lt;」と書きます' },
]

/** 1件以上のキューを表示している区間。 */
const shownIntervals = (cues: readonly Cue[]) => {
  const intervals: [number, number][] = []
  for (const { start, end } of cues) {
    const last = intervals.at(-1)
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else intervals.push([start, end])
  }
  return intervals
}
const shownText = (cues: readonly Cue[], time: number) =>
  cues
    .filter(({ start, end }) => start <= time && time < end)
    .map(({ text }) => text)
    .join('\n')

describe('検証の基準: 同じ内容の7形式', () => {
  it.each(['srt', 'ttml', 'srv1', 'srv2', 'srv3', 'json3'])('%s は同じキューになる', async (extension) => {
    const fileName = `動画.ja.${extension}`
    expect(await readSample(fileName)).toEqual({ kind: 'subtitle', fileName, lang: 'ja', cues: expected })
  })

  it('vtt は、行を重ねて繰り返していても表示時刻が一致する', async () => {
    const { cues } = await readSample('動画.ja.vtt')
    expect(shownIntervals(cues)).toEqual(shownIntervals(expected))
    expect(cues.map(({ start }) => start)).toEqual(expect.arrayContaining(expected.map(({ start }) => start)))
    // 行のつなぎ(約 0.01 秒)を避けた時刻では、画面に出る文も同じになる。
    for (const time of [0.5, 2, 4, 6, 8, 10, 12, 14.5, 16, 18]) {
      expect(shownText(cues, time)).toBe(shownText(expected, time))
    }
  })

  it('同名の修正版は、時刻が同じで文だけが違う', async () => {
    for (const name of ['動画.ja.vtt', '動画.ja.srt', '動画.en.vtt']) {
      const [original, revised] = await Promise.all([readSample(name), readSample(`revised/${name}`)])
      const times = ({ cues }: typeof original) => cues.map(({ start, end }) => [start, end])
      expect(times(revised)).toEqual(times(original))
      for (const [index, { text }] of revised.cues.entries())
        expect(text).not.toBe(original.cues[index]?.text)
    }
  })
})

describe('vtt', () => {
  it('キューの設定、タグ、行内の時刻、空白だけの行を取り除き、実体参照を戻す', async () => {
    const text = [
      'WEBVTT - 題名',
      'Kind: captions',
      '',
      'STYLE',
      '::cue { color: red }',
      '',
      'NOTE 注釈',
      '',
      '番号',
      '00:01.000 --> 01:00:02.500 align:start position:0%',
      ' ',
      '<v 話者>A<00:00:01.500><c.colorE5E5E5> B</c></v>',
      '&nbsp;',
      '<i>C</i> &lt;3 &amp;amp;',
    ].join('\n')
    expect(await cuesOf('a.vtt', text)).toEqual([{ start: 1, end: 3602.5, text: 'A B\nC <3 &amp;' }])
  })

  it.each(['\n', '\r\n', '\r'])('BOM が付いていても、改行が %j でも読める', async (newline) => {
    const text = ['\uFEFFWEBVTT', '', '00:01.000 --> 00:02.000', 'A', 'B', '', '00:03.000 --> 00:04.000', 'C']
    expect(await cuesOf('a.vtt', text.join(newline))).toEqual([
      { start: 1, end: 2, text: 'A\nB' },
      { start: 3, end: 4, text: 'C' },
    ])
  })
})

describe('srt', () => {
  it('番号とタグを取り除き、番号に見える文は残す', async () => {
    const text = [
      '1',
      '00:00:01,000 --> 00:00:02,000',
      '<i>斜体</i>と<b>太字</b> <3',
      '2026',
      '',
      '2',
      '01:00:00,250 --> 01:00:01,000 X1:0 X2:10 Y1:0 Y2:10',
      '{\\an8}<font color="#ffffff">A --> B</font>',
      '',
    ]
    for (const newline of ['\n', '\r\n']) {
      expect(await cuesOf('a.srt', text.join(newline))).toEqual([
        { start: 1, end: 2, text: '斜体と太字 <3\n2026' },
        { start: 3600.25, end: 3601, text: 'A --> B' },
      ])
    }
  })

  it('読めない時刻の区間だけを捨て、前の文に混ぜない', async () => {
    const text =
      '1\n00:00:01,000 --> 00:00:02,000\nA\n\n2\n00:00:03,000 --> ?\nB\n\n3\n00:00:05,000 --> 00:00:06,000\nC'
    expect((await cuesOf('a.srt', text)).map((cue) => cue.text)).toEqual(['A', 'C'])
  })
})

describe('追記', () => {
  /** `[開始, 長さ, ウィンドウ, 追記か, 文]` */
  type Event = readonly [number, number, number, boolean, string]
  const formats: [string, (events: readonly Event[]) => string][] = [
    [
      'srv2',
      (events) => {
        const text = ([t, d, w, append, body]: Event) =>
          `<text t="${t}" d="${d}" w="${w}"${append ? ' append="1"' : ''}>${body}</text>`
        return xml(`<timedtext>${events.map(text).join('')}</timedtext>`)
      },
    ],
    [
      'srv3',
      (events) => {
        const p = ([t, d, w, append, body]: Event) =>
          `<p t="${t}" d="${d}" w="${w}"${append ? ' a="1"' : ''}><s>${body}</s></p>`
        return xml(`<timedtext format="3"><body>${events.map(p).join('')}</body></timedtext>`)
      },
    ],
    [
      'json3',
      (events) =>
        JSON.stringify({
          events: events.map(([tStartMs, dDurationMs, wWinId, append, utf8]) => ({
            tStartMs,
            dDurationMs,
            wWinId,
            ...(append && { aAppend: 1 }),
            segs: [{ utf8 }],
          })),
        }),
    ],
  ]

  describe.each(formats)('%s', (extension, write) => {
    const join = (...events: Event[]) => cuesOf(`a.${extension}`, write(events))

    it('同じウィンドウの直前の行につなげ、ほかのウィンドウの行には混ぜない', async () => {
      const cues = await join(
        [1000, 4000, 1, false, 'A'],
        [1500, 3000, 2, false, 'X'],
        [2000, 3000, 1, true, ' B'],
        [2500, 2000, 2, true, ' Y'],
      )
      expect(cues).toEqual([
        { start: 1, end: 5, text: 'A B' },
        { start: 1.5, end: 4.5, text: 'X Y' },
      ])
    })

    it('改行だけの追記はキューを作らず、その後の追記は新しい行になる', async () => {
      const cues = await join(
        [1000, 4000, 1, false, 'A'],
        [1990, 3010, 1, true, '\n'],
        [2000, 4000, 1, true, 'B'],
        [2500, 3500, 1, true, ' C'],
      )
      expect(cues).toEqual([
        { start: 1, end: 5, text: 'A' },
        { start: 2, end: 6, text: 'B C' },
      ])
    })

    it('直前の行がない追記は、その要素の時刻で表示する', async () => {
      expect(await join([1000, 2000, 1, true, 'A'])).toEqual([{ start: 1, end: 3, text: 'A' }])
    })
  })

  it('文字も長さもない要素は、つなげる先にもならない', async () => {
    const text = xml(
      '<timedtext><text t="1000" d="4000" w="1">A</text><text t="1500" w="1"/><text t="2000" d="3000" w="1" append="1"> B</text></timedtext>',
    )
    expect(await cuesOf('a.srv2', text)).toEqual([{ start: 1, end: 5, text: 'A B' }])
  })
})

describe('キューの並びと検証', () => {
  it('開始時刻の順に並べ、同じ時刻なら元の順を保つ', async () => {
    const text = xml(
      '<transcript><text start="3" dur="1">C</text><text start="1" dur="1">A</text><text start="1" dur="2">B</text></transcript>',
    )
    expect((await cuesOf('a.srv1', text)).map((cue) => cue.text)).toEqual(['A', 'B', 'C'])
  })

  it('不正な区間と文のない区間だけを捨てる', async () => {
    const event = (tStartMs: unknown, dDurationMs: unknown, utf8: unknown) => ({
      tStartMs,
      dDurationMs,
      segs: [{ utf8 }],
    })
    const events = [
      event(1000, 1000, 'A'),
      event(-1000, 3000, '負の時刻'),
      event(2000, 0, '長さが0'),
      event(2000, undefined, '長さがない'),
      event(undefined, 2000, '開始がない'),
      event(2000, 1000, ' \n '),
      event(2000, 1000, 1),
      { tStartMs: 0, dDurationMs: 9000, id: 1 },
      null,
      event(3000, 1000, 'B'),
    ]
    expect((await cuesOf('a.json3', JSON.stringify({ events }))).map((cue) => cue.text)).toEqual(['A', 'B'])
  })

  it('秒とミリ秒のどちらで書かれていても、同じ値になる', async () => {
    const srv1 = await cuesOf('a.srv1', xml('<transcript><text start="0.1" dur="0.2">A</text></transcript>'))
    const srv3 = await cuesOf('a.srv3', xml('<timedtext><body><p t="100" d="200">A</p></body></timedtext>'))
    expect(srv1).toEqual([{ start: 0.1, end: 0.3, text: 'A' }])
    expect(srv3).toEqual(srv1)
  })

  it('拡張子の大文字と小文字を区別しない', async () => {
    const reading = await readText(
      'A.JA.SRV1',
      xml('<transcript><text start="1" dur="1">A</text></transcript>'),
    )
    expect(reading).toMatchObject({ fileName: 'A.JA.SRV1', lang: 'ja', cues: [{ text: 'A' }] })
  })
})

describe('読み取れない条件', () => {
  it.each([
    ['vtt', '先頭が WEBVTT ではない', '00:00:01.000 --> 00:00:02.000\nA'],
    ['vtt', '空', ''],
    ['srt', '時刻の区間がない', '1\nA\n'],
    ['srt', '区間を1件も解釈できない', '1\nA --> B\nC\n'],
    ['ttml', '構文エラー', '<tt><body><p begin="00:00:01.000" end="00:00:02.000">A</body></tt>'],
    ['ttml', 'ルート要素が違う', xml('<timedtext/>')],
    ['srv1', '構文エラー', '<transcript><text start="1" dur="1">A & B</text></transcript>'],
    ['srv1', 'ルート要素が違う', xml('<timedtext/>')],
    ['srv2', '構文エラー', '<timedtext><text t="1000" d="1000">A</timedtext>'],
    ['srv2', 'ルート要素が違う', xml('<transcript/>')],
    ['srv3', '構文エラー', '<timedtext><body>'],
    ['srv3', 'ルート要素が違う', xml('<html><body><p t="1000" d="1000">A</p></body></html>')],
    ['srv3', '空', ''],
    ['json3', '構文エラー', '{"events": ['],
    ['json3', '最上位が配列', '[]'],
    ['json3', '最上位が null', 'null'],
    ['json3', 'events がない', '{}'],
    ['json3', 'events が配列ではない', '{"events": {}}'],
  ])('%s: %s', async (extension, _, text) => {
    await expect(readText(`a.ja.${extension}`, text)).rejects.toThrow()
  })

  it.each([
    '動画.en.vtt',
    ...['vtt', 'srt', 'ttml', 'srv1', 'srv2', 'srv3', 'json3'].map((extension) => `動画.ja.${extension}`),
  ])('見本の broken/%s', async (name) => {
    await expect(readSample(`broken/${name}`)).rejects.toThrow()
  })

  it.each([
    ['vtt', 'WEBVTT\n'],
    ['srt', ''],
    ['srt', ' \r\n\r\n'],
    ['ttml', xml('<tt xmlns="http://www.w3.org/ns/ttml"><body/></tt>')],
    ['srv1', xml('<transcript/>')],
    ['srv2', xml('<timedtext/>')],
    ['srv3', xml('<timedtext format="3"><body/></timedtext>')],
    ['json3', '{"events": []}'],
  ])('構文が正しくキューが0件の %s(%j)は、読み取れたものとして扱う', async (extension, text) => {
    expect(await readText(`a.ja.${extension}`, text)).toMatchObject({ lang: 'ja', cues: [] })
  })
})

describe('言語', () => {
  it.each([
    ['en-ja', 'en', 'en'],
    ['ja-en-US', 'ja', 'ja'],
    ['en-zh-Hans', 'en', 'en'],
    ['zh-Hans', 'zh-Hans', 'zh'],
    ['en-US', 'en-US', 'en'],
    ['en-nP7-2PuUl7o', 'en', 'en'],
    ['en-orig', 'en', 'en'],
    ['en-US-orig', 'en-US', 'en'],
    ['zh-Hant-TW', 'zh-Hant-TW', 'zh'],
    ['es-419', 'es-419', 'es'],
    ['pt-BR', 'pt-BR', 'pt'],
    ['fil', 'fil', 'fil'],
    ['ja', 'ja', 'ja'],
  ])('%s は %s、主言語は %s', (part, lang, primary) => {
    expect(languageFromFileName(`動画 [id].${part}.vtt`)).toBe(lang)
    expect(parseLanguageTag(part)).toBe(lang)
    expect(primaryLanguage(lang)).toBe(primary)
  })

  it.each(['movie.srt', 'ja.srt', 'movie.sub.srt', 'movie.forced.srt', 'movie.x.srt', 'movie..srt', 'srt'])(
    '%s からは得られない',
    (fileName) => {
      expect(languageFromFileName(fileName)).toBeNull()
    },
  )

  it.each([
    ['動画.en-ja.vtt', 'en'],
    ['動画.ja-en-US.vtt', 'ja'],
    ['動画.en-zh-Hans.vtt', 'en'],
    ['動画.zh-Hans.vtt', 'zh-Hans'],
    ['動画.en-US.vtt', 'en-US'],
    ['動画.en-nP7-2PuUl7o.vtt', 'en'],
    ['動画.en-orig.vtt', 'en'],
    ['動画.srt', null],
    ['動画.sub.srt', null],
    ['動画.vtt', 'zh-Hans'],
    ['動画.ttml', 'en-US'],
  ])('見本の %s は %s', async (name, lang) => {
    const reading = await readSample(`languages/${name}`)
    expect(reading).toMatchObject({ fileName: name, lang })
    expect(reading.cues).toHaveLength(1)
  })

  const vtt = (language: string) =>
    `WEBVTT\nKind: captions\nLanguage: ${language}\n\n00:01.000 --> 00:02.000\nA`
  const ttml = (language: string) =>
    xml(`<tt xmlns="http://www.w3.org/ns/ttml" xml:lang="${language}"><body/></tt>`)

  it('ファイル名の言語を、ファイルの中の指定より優先する', async () => {
    expect(await readText('a.ja.vtt', vtt('en'))).toMatchObject({ lang: 'ja' })
    expect(await readText('a.ja.ttml', ttml('en'))).toMatchObject({ lang: 'ja' })
  })

  it('ファイル名から得られなければ、ファイルの中の指定を同じ規則で検証して使う', async () => {
    expect(await readText('a.sub.vtt', vtt('en-ja'))).toMatchObject({ lang: 'en' })
    expect(await readText('a.sub.ttml', ttml('pt-BR'))).toMatchObject({ lang: 'pt-BR' })
    expect(await readText('a.vtt', vtt('sub'))).toMatchObject({ lang: null })
    expect(await readText('a.ttml', ttml(''))).toMatchObject({ lang: null })
  })

  it('字幕の文にある Language: は使わない', async () => {
    const text = 'WEBVTT\n\n00:01.000 --> 00:02.000\nLanguage: fr'
    expect(await readText('a.vtt', text)).toMatchObject({ lang: null, cues: [{ text: 'Language: fr' }] })
  })
})
