import { describe, expect, it } from 'vitest'
import type { UnplayableCodecs } from '@/loudness/protocol'
import { type AudioSummary, type FileSummary, selectTrack } from '@/loudness/select-track'

const on = (codec: string | null): AudioSummary => ({ codec, enabled: true })
const off = (codec: string | null): AudioSummary => ({ codec, enabled: false })

const file = (audio: AudioSummary[], extra: Partial<FileSummary> = {}): FileSummary => ({
  audio,
  videoEnabled: true,
  isMp4: true,
  extension: 'mp4',
  ...extra,
})
const other = { isMp4: false, extension: 'webm' }

/** MP4 でだけ AC-3 を再生できるブラウザと、どちらでも再生できないブラウザ。 */
const ac3InMp4: UnplayableCodecs = { mp4: [], other: ['ac3'] }
const withoutAc3: UnplayableCodecs = { mp4: ['ac3'], other: ['ac3'] }

const track = (index: number, codec: string) => ({ index, codec })

describe('Chromium の MP4', () => {
  it('有効な音声のうち、最初の候補を選ぶ', () => {
    expect(selectTrack(file([on('aac'), off('aac')]), 'chromium', withoutAc3)).toEqual(track(0, 'aac'))
    expect(selectTrack(file([off('aac'), on('aac')]), 'chromium', withoutAc3)).toEqual(track(1, 'aac'))
    expect(selectTrack(file([on('ac3'), on('aac')]), 'chromium', withoutAc3)).toEqual(track(1, 'aac'))
    expect(selectTrack(file([on('ac3'), on('aac')]), 'chromium', ac3InMp4)).toEqual(track(0, 'ac3'))
  })

  it('映像だけが有効なら、どの音声も選ばない', () => {
    expect(selectTrack(file([off('aac'), off('aac')]), 'chromium', withoutAc3)).toBeNull()
  })

  it('映像と音声がすべて無効なら、フラグを無視する', () => {
    const everyDisabled = file([off('ac3'), off('aac')], { videoEnabled: false })
    expect(selectTrack(everyDisabled, 'chromium', withoutAc3)).toEqual(track(1, 'aac'))
  })

  it('有効な音声が候補にならなくても、無効な音声は選ばない', () => {
    expect(selectTrack(file([off('aac'), on('ac3')]), 'chromium', withoutAc3)).toEqual(track(1, 'ac3'))
  })
})

describe.each([
  ['Chromium のその他のコンテナ', 'chromium', other],
  ['Firefox の MP4', 'first-supported', {}],
  ['Firefox のその他のコンテナ', 'first-supported', other],
] as const)('%s', (_name, rule, container) => {
  it('フラグによらず、最初の候補を選ぶ', () => {
    expect(selectTrack(file([off('aac'), on('aac')], container), rule, withoutAc3)).toEqual(track(0, 'aac'))
    expect(selectTrack(file([off('aac'), off('aac')], container), rule, withoutAc3)).toEqual(track(0, 'aac'))
    expect(selectTrack(file([on('ac3'), off('aac')], container), rule, withoutAc3)).toEqual(track(1, 'aac'))
  })
})

describe('候補', () => {
  it('再生できないと答えたかどうかは、コンテナごとに調べる', () => {
    const audio = [on('ac3'), on('aac')]
    expect(selectTrack(file(audio), 'first-supported', ac3InMp4)).toEqual(track(0, 'ac3'))
    expect(selectTrack(file(audio, other), 'first-supported', ac3InMp4)).toEqual(track(1, 'aac'))
  })

  it('ブラウザに尋ねていない形式は残し、形式の分からない音声は除く', () => {
    expect(selectTrack(file([on('pcm-s16'), on('aac')]), 'chromium', withoutAc3)).toEqual(track(0, 'pcm-s16'))
    expect(selectTrack(file([on(null), on('aac')], other), 'chromium', withoutAc3)).toEqual(track(1, 'aac'))
  })

  it('残らなければ、除く前の最初の音声を選ぶ', () => {
    const standalone = { ...other, videoEnabled: false, extension: 'mp3' }
    const withoutMp3: UnplayableCodecs = { mp4: [], other: ['mp3'] }
    expect(selectTrack(file([on('mp3')], standalone), 'chromium', withoutMp3)).toEqual(track(0, 'mp3'))
    expect(selectTrack(file([on('mp3')], standalone), 'first-supported', withoutMp3)).toEqual(track(0, 'mp3'))
    expect(selectTrack(file([off(null), on('ac3')], other), 'chromium', withoutAc3)).toEqual(track(0, 'webm'))
  })
})

describe('ブラウザに直接確かめた場合', () => {
  it('番号の音声を、フラグや答えによらず選ぶ', () => {
    const mixed = file([on('aac'), off('ac3')])
    expect(selectTrack(mixed, { nativeIndex: 1 }, withoutAc3)).toEqual(track(1, 'ac3'))
    expect(selectTrack(mixed, { nativeIndex: 0 }, withoutAc3)).toEqual(track(0, 'aac'))
  })

  it('null なら、選ばない', () => {
    expect(selectTrack(file([on('aac')]), { nativeIndex: null }, withoutAc3)).toBeNull()
  })
})

it('音声が入っていなければ、選ばない', () => {
  for (const rule of ['chromium', 'first-supported', { nativeIndex: null }] as const) {
    expect(selectTrack(file([]), rule, withoutAc3)).toBeNull()
  }
})
