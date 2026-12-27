import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { snapFrameRate } from '@/loudness/frame-rate'
import { inspect } from '@/loudness/inspect'
import type { SelectionRule, UnplayableCodecs } from '@/loudness/protocol'

const directory = new URL('../../fixtures/generated/', import.meta.url)
const withoutAc3: UnplayableCodecs = { mp4: ['ac3'], other: ['ac3'] }

/** `pnpm fixtures` で作った素材を調べる。 */
async function inspectFixture(name: string, rule: SelectionRule = 'chromium', unplayable = withoutAc3) {
  const file = new File([await readFile(new URL(name, directory))], name)
  const { response, source } = await inspect({ type: 'inspect', file, rule, unplayable })
  expect(source !== null).toBe(response.type === 'inspected' && response.track !== null)
  return response
}

const inspected = (rest: object) => ({ type: 'inspected', ...rest })

afterEach(() => vi.unstubAllGlobals())

describe('ファイルの調査', () => {
  it('音声が入っていなければ、null にする', async () => {
    expect(await inspectFixture('no-audio.mp4')).toEqual(inspected({ track: null, videoFps: 30 }))
  })

  it.each([
    ['two-first.mp4', { index: 0, codec: 'aac' }],
    ['two-second.mp4', { index: 1, codec: 'aac' }],
    ['two-video-only.mp4', null],
    ['two-none.mp4', { index: 0, codec: 'aac' }],
    ['two.webm', { index: 0, codec: 'opus' }],
    ['aac-on-ac3-off.mp4', { index: 0, codec: 'aac' }],
    ['ac3-aac.mkv', { index: 1, codec: 'aac' }],
  ])('Chromium の規則で %s を調べる', async (name, track) => {
    expect(await inspectFixture(name)).toMatchObject(inspected({ track }))
  })

  it.each([
    ['two-second.mp4', { index: 0, codec: 'aac' }],
    ['two-video-only.mp4', { index: 0, codec: 'aac' }],
  ])('Firefox の規則で %s を調べる', async (name, track) => {
    expect(await inspectFixture(name, 'first-supported')).toMatchObject(inspected({ track }))
  })

  it.each(['mp3', 'flac'])('ほかのコンテナに入った %s を再生できなくても、単体なら選ぶ', async (codec) => {
    const standaloneOnly: UnplayableCodecs = { mp4: [], other: ['mp3', 'flac'] }
    expect(await inspectFixture(`loud.${codec}`, 'chromium', standaloneOnly)).toEqual(
      inspected({ track: { index: 0, codec }, videoFps: null }),
    )
  })

  it.each([
    ['alaw.mkv', 'alaw'],
    ['ulaw.mkv', 'ulaw'],
  ])('%s の、Mediabunny が答えない形式と復号の設定を求める', async (name, codec) => {
    const file = new File([await readFile(new URL(name, directory))], name)
    const { response, source } = await inspect({
      type: 'inspect',
      file,
      rule: 'chromium',
      unplayable: withoutAc3,
    })
    expect(response).toMatchObject(inspected({ track: { index: 0, codec } }))
    expect(await source?.decoderConfig()).toEqual({ codec, sampleRate: 48000, numberOfChannels: 2 })
  })

  it('MOV に入った Vorbis の形式を求める', async () => {
    expect(await inspectFixture('vorbis.mov')).toMatchObject(
      inspected({ track: { index: 0, codec: 'vorbis' } }),
    )
  })

  it('音声だけのファイルでは、フレームレートを null にする', async () => {
    expect(await inspectFixture('surround-7.1.flac')).toEqual(
      inspected({ track: { index: 0, codec: 'flac' }, videoFps: null }),
    )
  })

  it.each([
    ['fps-23.976.webm', 24000 / 1001],
    ['fps-29.97.mp4', 30000 / 1001],
    ['fps-13.mp4', 13],
  ])('%s のフレームレートを求める', async (name, videoFps) => {
    expect(await inspectFixture(name)).toMatchObject({ videoFps })
  })

  it.each([
    ['no-duration.webm', 12],
    ['short.mp4', 3],
  ])('%s の全体の長さを求める', async (name, seconds) => {
    const file = new File([await readFile(new URL(name, directory))], name)
    const { source, measureDuration } = await inspect({
      type: 'inspect',
      file,
      rule: 'chromium',
      unplayable: withoutAc3,
    })
    expect(await measureDuration()).toBeCloseTo(seconds, 1)
    expect(await source?.duration()).toBeCloseTo(seconds, 1)
  })

  it.each([
    ['構造を読めなければ', 'broken.mp4'],
    ['映像も音声も見つからなければ', 'loud-flac.ogg'],
  ])('%s、AudioDecoder の有無で理由を分ける', async (_, name) => {
    vi.stubGlobal('AudioDecoder', undefined)
    expect(await inspectFixture(name)).toEqual({ type: 'failed', reason: 'no-webcodecs' })
    vi.stubGlobal('AudioDecoder', class {})
    expect(await inspectFixture(name)).toEqual({ type: 'failed', reason: 'unsupported' })
  })
})

describe('フレームレートを標準の値に揃える', () => {
  it.each([
    [23.97506593143131, 24000 / 1001],
    [30.00300030003001, 30],
    [15.0007, 15],
    [59.94, 60000 / 1001],
    [60, 60],
    [119.88, 120000 / 1001],
  ])('%f fps を %f fps に揃える', (average, expected) => {
    expect(snapFrameRate(average)).toBe(expected)
  })

  it('差が 0.05% を超えれば、平均のまま使う', () => {
    expect(snapFrameRate(13)).toBe(13)
    expect(snapFrameRate(24.02)).toBe(24.02)
  })
})
