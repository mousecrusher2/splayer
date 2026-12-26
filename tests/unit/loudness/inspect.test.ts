import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { snapFrameRate } from '@/loudness/frame-rate'
import { inspect } from '@/loudness/inspect'
import type { PlayableCodecs, SelectionRule } from '@/loudness/protocol'

const directory = new URL('../../fixtures/generated/', import.meta.url)
const playable: PlayableCodecs = { mp4: ['aac'], other: ['aac', 'opus', 'flac'] }

/** `pnpm fixtures` で作った素材を調べる。 */
async function inspectFixture(name: string, rule: SelectionRule = 'chromium', codecs = playable) {
  const file = new File([await readFile(new URL(name, directory))], name)
  const { response, source } = await inspect({ type: 'inspect', file, rule, playable: codecs })
  expect(source !== null).toBe(response.type === 'inspected' && response.track !== null)
  return response
}

const inspected = (rest: object) => ({ type: 'inspected', ...rest })

afterEach(() => vi.unstubAllGlobals())

describe('ファイルの調査', () => {
  it('音声が入っていなければ、どちらも null にする', async () => {
    expect(await inspectFixture('no-audio.mp4')).toEqual(
      inspected({ track: null, unplayable: null, videoFps: 30 }),
    )
  })

  it.each([
    ['two-first.mp4', { track: { index: 0, codec: 'aac' }, unplayable: null }],
    ['two-second.mp4', { track: { index: 1, codec: 'aac' }, unplayable: null }],
    ['two-video-only.mp4', { track: null, unplayable: { codec: 'aac' } }],
    ['two-none.mp4', { track: { index: 0, codec: 'aac' }, unplayable: null }],
    ['two.webm', { track: { index: 0, codec: 'opus' }, unplayable: null }],
    ['ac3-on-aac-off.mp4', { track: null, unplayable: { codec: 'ac3' } }],
    ['aac-on-ac3-off.mp4', { track: { index: 0, codec: 'aac' }, unplayable: null }],
    ['ac3-aac.mkv', { track: { index: 1, codec: 'aac' }, unplayable: null }],
    ['ac3-only.mp4', { track: null, unplayable: { codec: 'ac3' } }],
  ])('Chromium の規則で %s を調べる', async (name, selection) => {
    expect(await inspectFixture(name)).toMatchObject(inspected(selection))
  })

  it.each([
    ['two-second.mp4', { track: { index: 0, codec: 'aac' }, unplayable: null }],
    ['two-video-only.mp4', { track: { index: 0, codec: 'aac' }, unplayable: null }],
    ['ac3-on-aac-off.mp4', { track: { index: 1, codec: 'aac' }, unplayable: null }],
    ['ac3-only.mp4', { track: null, unplayable: { codec: 'ac3' } }],
  ])('Firefox の規則で %s を調べる', async (name, selection) => {
    expect(await inspectFixture(name, 'first-supported')).toMatchObject(inspected(selection))
  })

  it.each(['mp3', 'flac'])('ほかのコンテナに入った %s を再生できなくても、単体なら選ぶ', async (codec) => {
    const standaloneOnly: PlayableCodecs = { mp4: ['aac'], other: [] }
    expect(await inspectFixture(`loud.${codec}`, 'chromium', standaloneOnly)).toEqual(
      inspected({ track: { index: 0, codec }, unplayable: null, videoFps: null }),
    )
  })

  it.each([
    ['alaw.mkv', 'alaw'],
    ['ulaw.mkv', 'ulaw'],
  ])('%s の、Mediabunny が答えない形式と復号の設定を求める', async (name, codec) => {
    const file = new File([await readFile(new URL(name, directory))], name)
    const codecs: PlayableCodecs = { mp4: [], other: ['alaw', 'ulaw'] }
    const { response, source } = await inspect({ type: 'inspect', file, rule: 'chromium', playable: codecs })
    expect(response).toMatchObject(inspected({ track: { index: 0, codec }, unplayable: null }))
    expect(await source?.decoderConfig()).toEqual({ codec, sampleRate: 48000, numberOfChannels: 2 })
  })

  it('MOV に入った Vorbis の形式を求める', async () => {
    const vorbis: PlayableCodecs = { mp4: ['vorbis'], other: [] }
    expect(await inspectFixture('vorbis.mov', 'chromium', vorbis)).toMatchObject(
      inspected({ track: { index: 0, codec: 'vorbis' }, unplayable: null }),
    )
  })

  it('形式が分からなければ、拡張子を示す', async () => {
    expect(await inspectFixture('mp2.mkv')).toMatchObject(
      inspected({ track: null, unplayable: { codec: 'mkv' } }),
    )
  })

  it('音声だけのファイルでは、フレームレートを null にする', async () => {
    expect(await inspectFixture('surround-7.1.flac')).toEqual(
      inspected({ track: { index: 0, codec: 'flac' }, unplayable: null, videoFps: null }),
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
    const { source, measureDuration } = await inspect({ type: 'inspect', file, rule: 'chromium', playable })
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
