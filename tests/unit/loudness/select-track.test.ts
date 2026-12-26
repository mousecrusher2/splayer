import { describe, expect, it } from 'vitest'
import type { PlayableCodecs } from '@/loudness/protocol'
import { type AudioSummary, type FileSummary, selectTrack } from '@/loudness/select-track'

const on = (codec: string | null): AudioSummary => ({ codec, enabled: true })
const off = (codec: string | null): AudioSummary => ({ codec, enabled: false })

const file = (audio: AudioSummary[], extra: Partial<FileSummary> = {}): FileSummary => ({
  audio,
  hasVideo: true,
  videoEnabled: true,
  isMp4: true,
  extension: 'mp4',
  ...extra,
})
const other = { isMp4: false, extension: 'webm' }

/** Chrome と Firefox は AC-3 を再生できず、Edge は MP4 でだけ再生できる。 */
const withoutAc3: PlayableCodecs = { mp4: ['aac', 'opus'], other: ['aac', 'opus'] }
const withAc3: PlayableCodecs = { mp4: ['aac', 'opus', 'ac3'], other: ['aac', 'opus'] }

const track = (index: number, codec: string) => ({ track: { index, codec }, unplayable: null })
const unplayable = (codec: string) => ({ track: null, unplayable: { codec } })
const noAudio = { track: null, unplayable: null }

describe('Chromium の MP4', () => {
  it('有効な音声のうち、再生できる最初のものを選ぶ', () => {
    expect(selectTrack(file([on('aac'), off('aac')]), 'chromium', withoutAc3)).toEqual(track(0, 'aac'))
    expect(selectTrack(file([off('aac'), on('aac')]), 'chromium', withoutAc3)).toEqual(track(1, 'aac'))
    expect(selectTrack(file([on('ac3'), on('aac')]), 'chromium', withoutAc3)).toEqual(track(1, 'aac'))
  })

  it('映像だけが有効なら、どの音声も選ばない', () => {
    expect(selectTrack(file([off('aac'), off('aac')]), 'chromium', withoutAc3)).toEqual(unplayable('aac'))
  })

  it('映像と音声がすべて無効なら、フラグを無視する', () => {
    const everyDisabled = file([off('ac3'), off('aac')], { videoEnabled: false })
    expect(selectTrack(everyDisabled, 'chromium', withoutAc3)).toEqual(track(1, 'aac'))
  })

  it('混在例: 有効な AC-3 が再生できなければ、無効な AAC は使わない', () => {
    const mixed = file([on('ac3'), off('aac')])
    expect(selectTrack(mixed, 'chromium', withoutAc3)).toEqual(unplayable('ac3'))
    expect(selectTrack(mixed, 'chromium', withAc3)).toEqual(track(0, 'ac3'))
  })
})

describe('Chromium のその他のコンテナ', () => {
  it('フラグによらず、最初の再生できる音声を選ぶ', () => {
    expect(selectTrack(file([off('opus'), on('opus')], other), 'chromium', withoutAc3)).toEqual(
      track(0, 'opus'),
    )
    expect(selectTrack(file([on('ac3'), off('aac')], other), 'chromium', withAc3)).toEqual(track(1, 'aac'))
  })

  it('再生できる音声がなければ、どれも選ばない', () => {
    expect(selectTrack(file([off('ac3')], other), 'chromium', withoutAc3)).toEqual(unplayable('ac3'))
  })
})

describe('Firefox', () => {
  it('コンテナとフラグによらず、最初の再生できる音声を選ぶ', () => {
    expect(selectTrack(file([off('aac'), on('aac')]), 'first-supported', withoutAc3)).toEqual(track(0, 'aac'))
    expect(selectTrack(file([off('aac'), off('aac')]), 'first-supported', withoutAc3)).toEqual(
      track(0, 'aac'),
    )
    expect(selectTrack(file([on('ac3'), off('aac')]), 'first-supported', withoutAc3)).toEqual(track(1, 'aac'))
    expect(selectTrack(file([on('opus')], other), 'first-supported', withoutAc3)).toEqual(track(0, 'opus'))
  })

  it('再生できる音声がなければ、どれも選ばない', () => {
    expect(selectTrack(file([on('ac3')]), 'first-supported', withoutAc3)).toEqual(unplayable('ac3'))
  })
})

describe('ブラウザに直接確かめた場合', () => {
  it('番号の音声を、フラグや再生可否の推定によらず選ぶ', () => {
    const mixed = file([on('aac'), off('ac3')])
    expect(selectTrack(mixed, { nativeIndex: 1 }, withoutAc3)).toEqual(track(1, 'ac3'))
    expect(selectTrack(mixed, { nativeIndex: 0 }, withoutAc3)).toEqual(track(0, 'aac'))
  })

  it('null なら、再生できる音声があっても選ばない', () => {
    expect(selectTrack(file([on('aac')]), { nativeIndex: null }, withoutAc3)).toEqual(unplayable('aac'))
  })
})

describe('映像のないファイル', () => {
  const audioOnly = (extension: string, extra: Partial<FileSummary> = {}) => ({
    ...other,
    hasVideo: false,
    videoEnabled: false,
    extension,
    ...extra,
  })
  /** 単体の MP3 と FLAC は再生できても、ほかのコンテナに入ったものは再生できない。 */
  const standaloneOnly: PlayableCodecs = { mp4: ['aac'], other: ['opus'] }

  it.each([
    ['chromium', 'mp3'],
    ['chromium', 'flac'],
    ['first-supported', 'mp3'],
    ['first-supported', 'flac'],
  ] as const)('%s の規則で、ほかのコンテナでの対応によらず、単体の %s を選ぶ', (rule, codec) => {
    expect(selectTrack(file([on(codec)], audioOnly(codec)), rule, standaloneOnly)).toEqual(track(0, codec))
  })

  it('再生できると分かっている音声があれば、それを選ぶ', () => {
    const mixed = file([on('flac'), on('opus')], audioOnly('mkv'))
    expect(selectTrack(mixed, 'chromium', standaloneOnly)).toEqual(track(1, 'opus'))
  })

  it('分からなければ、最初の有効な音声を選ぶ', () => {
    const unknown = file([off('ac3'), on('eac3')], audioOnly('m4a', { isMp4: true }))
    expect(selectTrack(unknown, 'chromium', standaloneOnly)).toEqual(track(1, 'eac3'))
    expect(selectTrack(file([off(null)], audioOnly('xyz')), 'chromium', standaloneOnly)).toEqual(
      track(0, 'xyz'),
    )
  })

  it('映像があれば、単体での対応からは推測しない', () => {
    expect(selectTrack(file([on('flac')], other), 'chromium', standaloneOnly)).toEqual(unplayable('flac'))
  })

  it('どの音声も選択されていないと確かめられたら、選ばない', () => {
    const silent = file([on('mp3')], audioOnly('mp3'))
    expect(selectTrack(silent, { nativeIndex: null }, standaloneOnly)).toEqual(unplayable('mp3'))
  })
})

describe('どの音声も選ばれない場合', () => {
  it('音声が入っていなければ、形式も示さない', () => {
    for (const rule of ['chromium', 'first-supported', { nativeIndex: null }] as const) {
      expect(selectTrack(file([]), rule, withoutAc3)).toEqual(noAudio)
    }
  })

  it('最初の有効な音声の形式を示す', () => {
    expect(selectTrack(file([off('eac3'), on('ac3'), on('alac')]), 'chromium', withoutAc3)).toEqual(
      unplayable('ac3'),
    )
  })

  it('有効な音声がなければ、先頭の音声の形式を示す', () => {
    expect(selectTrack(file([off('eac3'), off('ac3')]), 'chromium', withoutAc3)).toEqual(unplayable('eac3'))
  })

  it('形式を特定できなければ、拡張子を示す', () => {
    expect(selectTrack(file([on(null), off('ac3')]), 'chromium', withoutAc3)).toEqual(unplayable('mp4'))
  })
})
