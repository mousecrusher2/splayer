import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFileId } from '@/input/file-id'
import type { LoudnessClient } from '@/loudness/client'
import type { Done, Failed, Inspected } from '@/loudness/protocol'
import type { SessionContext } from '@/session/context'
import { prepare } from '@/session/prepare'
import { loudnessKey } from '@/storage/loudness-cache'
import { failing, getRaw, putRaw, resetRecords } from '../storage/memory-db'
import { addCandidate, createStore } from './fakes'

vi.mock('@/storage/db', () => import('../storage/memory-db'))
beforeEach(resetRecords)

const track = { index: 1, codec: 'opus' }
const withTrack: Inspected = { type: 'inspected', track, unplayable: null, videoFps: 30 }
const loudLufs = -24 + 20 * Math.log10(2)
const file = new File(['media'], 'video.mp4', { lastModified: 1 })
const fileId = (await createFileId(file)) ?? ''
const key = loudnessKey(fileId, track)
const cache = (lufs: number | null, recordKey = key) =>
  putRaw('loudness', recordKey, { key: recordKey, lufs })

type Options = {
  analyzeLoudness?: boolean
  inspected?: Inspected | Failed
  /** 解析したときの結果。 */
  result?: Done | Failed
  pendingData?: number
}

async function run({
  analyzeLoudness = true,
  inspected = withTrack,
  result = { type: 'done', lufs: -30 },
  pendingData = 0,
}: Options = {}) {
  const store = createStore({ analyzeLoudness })
  const play = vi.fn(async () => {})
  const video = { play, duration: 100, currentTime: 0, volume: 1, muted: false, playbackRate: 1 }
  const element = video as unknown as HTMLVideoElement
  const id = addCandidate(store, file.name, element)
  store.acceptCandidate()
  store.updateSession(id, { pendingData })
  const analyze = vi.fn(async () => result)
  const client: LoudnessClient = {
    inspect: async () => inspected,
    measureDuration: async () => null,
    analyze,
    terminate: () => {},
  }
  const context: SessionContext = {
    store,
    id,
    video: element,
    signal: new AbortController().signal,
    fail: () => {},
    hold: null,
    mediaTime: null,
  }
  void prepare(context, file, { createClient: () => client })
  await vi.waitFor(() => expect(play.mock.calls.length + pendingData).toBeGreaterThan(0))
  if (pendingData > 0) await new Promise((resolve) => setTimeout(resolve, 50))
  return {
    analyses: analyze.mock.calls.length,
    plays: play.mock.calls.length,
    volume: video.volume,
    loudness: store.session(id)?.loudness,
    notices: store.get().notices.map(({ kind }) => kind),
  }
}

describe('有効な記録があるとき', () => {
  it.each([true, false])('解析も動画データの待機もせず、補正して始める(解析の設定: %s)', async (enabled) => {
    cache(loudLufs)
    // 解析機能がなくても同じ経路を通る。`analyze` を呼ばないため、`AudioDecoder` の有無は結果に影響しない。
    const result: Failed = { type: 'failed', reason: 'no-webcodecs' }
    const outcome = await run({ analyzeLoudness: enabled, pendingData: 1, result })
    expect(outcome).toMatchObject({ analyses: 0, plays: 1, notices: [] })
    expect(outcome.volume).toBeCloseTo(0.5)
    expect(outcome.loudness).toEqual({ kind: 'measured', lufs: loudLufs })
  })

  it('値の定まらなかった記録でも、解析し直さない', async () => {
    cache(null)
    expect(await run({ pendingData: 1 })).toEqual({
      analyses: 0,
      plays: 1,
      volume: 1,
      loudness: { kind: 'unmeasurable' },
      notices: [],
    })
  })
})

describe('使える記録がないとき', () => {
  it('読み出しに失敗したら、解析する', async () => {
    cache(loudLufs)
    failing.add('read')
    expect(await run()).toMatchObject({ analyses: 1, plays: 1, volume: 1, notices: [] })
  })

  it('オプトアウト中に読み出しに失敗したら、通知も解析もせずに元の音量で始める', async () => {
    cache(loudLufs)
    failing.add('read')
    expect(await run({ analyzeLoudness: false, pendingData: 1 })).toEqual({
      analyses: 0,
      plays: 1,
      volume: 1,
      loudness: { kind: 'none' },
      notices: [],
    })
  })

  it('別の音声の記録は使わない', async () => {
    cache(loudLufs, loudnessKey(fileId, { index: 0, codec: 'opus' }))
    expect(await run()).toMatchObject({ analyses: 1, volume: 1 })
  })

  it('解析機能がなければ、補正されないことを伝える', async () => {
    const result: Failed = { type: 'failed', reason: 'no-webcodecs' }
    expect(await run({ result, pendingData: 1 })).toMatchObject({
      plays: 1,
      volume: 1,
      notices: ['unavailable-webcodecs'],
    })
  })
})

it('再生される音声がなければ、記録があっても使わない', async () => {
  cache(loudLufs)
  cache(loudLufs, loudnessKey(fileId, { index: 0, codec: 'ac3' }))
  const inspected: Inspected = { ...withTrack, track: null, unplayable: { codec: 'ac3' } }
  expect(await run({ inspected, pendingData: 1 })).toMatchObject({
    analyses: 0,
    plays: 1,
    volume: 1,
    loudness: { kind: 'unplayable', codec: 'ac3' },
    notices: ['unplayable-audio'],
  })
})

describe('保存', () => {
  it.each([loudLufs, null])('最後まで終わった結果(%s)を保存する', async (lufs) => {
    await run({ result: { type: 'done', lufs } })
    expect(getRaw('loudness', key)).toEqual({ key, lufs })
  })

  it('失敗した結果は保存しない', async () => {
    await run({ result: { type: 'failed', reason: 'error', codec: 'opus' } })
    await run({ result: { type: 'failed', reason: 'unsupported', codec: 'opus' } })
    expect(getRaw('loudness', key)).toBeUndefined()
  })

  it('保存に失敗しても、通知せずに今回の結果で補正する', async () => {
    failing.add('write')
    const outcome = await run({ result: { type: 'done', lufs: loudLufs } })
    expect(outcome).toMatchObject({ plays: 1, notices: [] })
    expect(outcome.volume).toBeCloseTo(0.5)
  })
})
