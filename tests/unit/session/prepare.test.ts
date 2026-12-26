import { describe, expect, it, vi } from 'vitest'
import type { LoudnessClient } from '@/loudness/client'
import type { Done, Failed, Inspected } from '@/loudness/protocol'
import type { SessionContext } from '@/session/context'
import { prepare } from '@/session/prepare'
import type { Settings } from '@/storage/settings'
import { addCandidate, createStore, settle } from './fakes'

// 実際の計算は別のスレッドで行われ、終わる時機がテストから決められない。
vi.mock('@/input/file-id', () => ({ createFileId: async ({ name }: File) => name }))

const withTrack: Inspected = {
  type: 'inspected',
  track: { index: 0, codec: 'opus' },
  unplayable: null,
  videoFps: 30,
}
const withoutAudio: Inspected = { type: 'inspected', track: null, unplayable: null, videoFps: 30 }
const unplayableAudio: Inspected = { ...withoutAudio, unplayable: { codec: 'ac3' } }
/** 補正の倍率が 0.5 倍(-6.02 dB)になる値。 */
const loud: Done = { type: 'done', lufs: -24 + 20 * Math.log10(2) }

/** 結果を返す時機を、テストから決められる Worker。 */
function fakeClient() {
  const inspection = Promise.withResolvers<Inspected | Failed>()
  const measurement = Promise.withResolvers<number | null>()
  const analysis = Promise.withResolvers<Done | Failed>()
  let report: (ratio: number) => void = () => {}
  const client = {
    inspect: vi.fn(() => inspection.promise),
    measureDuration: vi.fn(() => measurement.promise),
    analyze: vi.fn((onProgress: (ratio: number) => void) => {
      report = onProgress
      return analysis.promise
    }),
    terminate: vi.fn(),
  } satisfies LoudnessClient
  return {
    client,
    progress: (ratio: number) => report(ratio),
    async inspected(result: Inspected | Failed) {
      inspection.resolve(result)
      await settle()
    },
    async measured(seconds: number | null) {
      measurement.resolve(seconds)
      await settle()
    },
    async analyzed(result: Done | Failed) {
      analysis.resolve(result)
      await settle()
    },
  }
}

function setup(settings: Partial<Settings> = {}, pendingData = 0, name = 'video.mp4', duration = 100) {
  const store = createStore(settings)
  const play = vi.fn(async () => {})
  const video = { play, duration, currentTime: 0, volume: 1, muted: false, playbackRate: 1 }
  const element = video as unknown as HTMLVideoElement
  const id = addCandidate(store, name, element)
  const session = store.acceptCandidate()
  store.updateSession(id, { pendingData })
  const lifetime = new AbortController()
  const fail = vi.fn()
  const context: SessionContext = {
    store,
    id,
    video: element,
    signal: lifetime.signal,
    fail,
    hold: null,
    mediaTime: null,
  }
  const worker = fakeClient()
  const finished = prepare(context, session.file, { createClient: () => worker.client })
  return {
    ...worker,
    store,
    video,
    play,
    lifetime,
    finished,
    loudness: () => store.session(id)?.loudness,
    notices: () => store.get().notices.map(({ kind, detail }) => [kind, detail]),
    async dataLoaded() {
      store.updateSession(id, { pendingData: 0 })
      await settle()
    },
    async optOut(analyzeLoudness = false) {
      store.updateSettings({ analyzeLoudness })
      await settle()
    },
  }
}

describe('解析と動画データの待ち合わせ', () => {
  it('調査が終わるまで再生せず、解析の進み具合を示す', async () => {
    const t = setup()
    await settle()
    expect(t.loudness()).toEqual({ kind: 'pending' })
    await t.inspected(withTrack)
    expect(t.store.get().session).toMatchObject({ track: withTrack.track, videoFps: 30 })
    // 実際に解析が始まるまで、進み具合は示さない。
    expect(t.loudness()).toEqual({ kind: 'pending' })
    t.progress(0.4)
    expect(t.loudness()).toEqual({ kind: 'analyzing', progress: 0.4 })
    expect(t.play).not.toHaveBeenCalled()
  })

  it('解析が先に終わっても、読み込みが終わってから1回だけ再生する', async () => {
    const t = setup({}, 1)
    await t.inspected(withTrack)
    await t.analyzed(loud)
    expect(t.loudness()).toEqual({ kind: 'measured', lufs: loud.lufs })
    expect(t.play).not.toHaveBeenCalled()
    await t.dataLoaded()
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.video.volume).toBeCloseTo(0.5)
  })

  it('読み込みが先に終わっても、解析が終わってから1回だけ再生する', async () => {
    const t = setup({}, 1)
    await t.inspected(withTrack)
    await t.dataLoaded()
    expect(t.play).not.toHaveBeenCalled()
    await t.analyzed(loud)
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.video.volume).toBeCloseTo(0.5)
  })

  it('待っている間に変えた音量、ミュート、速度で始める', async () => {
    const t = setup()
    await t.inspected(withTrack)
    t.store.updateSettings({ volume: 0.5, muted: true, rate: 1.5 })
    await t.analyzed(loud)
    expect(t.video.volume).toBeCloseTo(0.25)
    expect(t.video).toMatchObject({ muted: true, playbackRate: 1.5 })
  })

  it('-24 LUFS 以下なら、音量を変えない', async () => {
    const t = setup()
    await t.inspected(withTrack)
    await t.analyzed({ type: 'done', lufs: -30 })
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.video.volume).toBe(1)
    expect(t.notices()).toEqual([])
  })

  it('無音でラウドネスが定まらなければ、通知せずに元の音量で再生する', async () => {
    const t = setup()
    await t.inspected(withTrack)
    await t.analyzed({ type: 'done', lufs: null })
    expect(t.loudness()).toEqual({ kind: 'unmeasurable' })
    expect(t.video.volume).toBe(1)
    expect(t.notices()).toEqual([])
  })
})

describe('待たずに再生する場合', () => {
  it('音声がなければ、通知しない', async () => {
    const t = setup({}, 1)
    await t.inspected(withoutAudio)
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.client.analyze).not.toHaveBeenCalled()
    expect(t.loudness()).toEqual({ kind: 'none' })
    expect(t.notices()).toEqual([])
  })

  it.each([true, false])('音声が再生されなければ、そのことを伝える(解析の設定: %s)', async (enabled) => {
    const t = setup({ analyzeLoudness: enabled }, 1)
    await t.inspected(unplayableAudio)
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.client.analyze).not.toHaveBeenCalled()
    expect(t.loudness()).toEqual({ kind: 'unplayable', codec: 'ac3' })
    expect(t.notices()).toEqual([['unplayable-audio', 'ac3']])
  })

  it('オプトアウト中は、解析も通知もしない', async () => {
    const t = setup({ analyzeLoudness: false }, 1)
    await t.inspected(withTrack)
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.client.analyze).not.toHaveBeenCalled()
    expect(t.loudness()).toEqual({ kind: 'none' })
    expect(t.notices()).toEqual([])
  })

  it('解析機能がなければ、補正されないことを伝える', async () => {
    const t = setup({}, 1)
    await t.inspected(withTrack)
    await t.analyzed({ type: 'failed', reason: 'no-webcodecs' })
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.loudness()).toEqual({ kind: 'unavailable' })
    expect(t.notices()).toEqual([['unavailable-webcodecs', null]])
  })

  it('解析機能がなく、構造も読めない場合も同じにする', async () => {
    const t = setup({}, 1)
    await t.inspected({ type: 'failed', reason: 'no-webcodecs' })
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.loudness()).toEqual({ kind: 'unavailable' })
    expect(t.notices()).toEqual([['unavailable-webcodecs', null]])
  })
})

describe('解析できない場合', () => {
  it.each([
    [{ codec: 'dts' }, 'unsupported-codec', 'dts'],
    [{ codec: 'flac', sampleRate: 37800 }, 'unsupported-sample-rate', 'flac'],
    [{ codec: 'flac', channels: 8 }, 'unsupported-channels', 'flac'],
  ])('unsupported(%j)では形式を伝え、読み込みを待って再生する', async (format, kind, detail) => {
    const t = setup({}, 1)
    await t.inspected(withTrack)
    await t.analyzed({ type: 'failed', reason: 'unsupported', ...format })
    expect(t.loudness()).toEqual({ kind: 'unsupported', ...format })
    expect(t.notices()).toEqual([[kind, detail]])
    expect(t.play).not.toHaveBeenCalled()
    await t.dataLoaded()
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.video.volume).toBe(1)
  })

  it('解析に失敗したら、そのことを伝え、読み込みを待って再生する', async () => {
    const t = setup({}, 1)
    await t.inspected(withTrack)
    await t.analyzed({ type: 'failed', reason: 'error', codec: 'opus' })
    expect(t.loudness()).toEqual({ kind: 'failed' })
    expect(t.notices()).toEqual([['analysis-failed', null]])
    expect(t.play).not.toHaveBeenCalled()
    await t.dataLoaded()
    expect(t.play).toHaveBeenCalledTimes(1)
  })

  it('構造を読めず、コーデックが分からなければ、拡張子を示す', async () => {
    const t = setup({}, 1, '動画.名前.MKV')
    await t.inspected({ type: 'failed', reason: 'unsupported' })
    expect(t.loudness()).toEqual({ kind: 'unsupported', codec: 'mkv' })
    expect(t.notices()).toEqual([['unsupported-codec', 'mkv']])
    expect(t.play).not.toHaveBeenCalled()
    await t.dataLoaded()
    expect(t.play).toHaveBeenCalledTimes(1)
  })

  it('調査の途中で Worker が落ちたら、読み込みを待って補正なしで再生する', async () => {
    const t = setup({}, 1)
    await t.inspected({ type: 'failed', reason: 'error' })
    expect(t.loudness()).toEqual({ kind: 'failed' })
    expect(t.notices()).toEqual([['analysis-failed', null]])
    expect(t.play).not.toHaveBeenCalled()
    await t.dataLoaded()
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.client.analyze).not.toHaveBeenCalled()
  })

  it.each(['no-webcodecs', 'unsupported', 'error'] as const)(
    'オプトアウト中に調査が %s で失敗しても、通知せず、待たない',
    async (reason) => {
      const t = setup({ analyzeLoudness: false }, 1)
      await t.inspected({ type: 'failed', reason })
      expect(t.play).toHaveBeenCalledTimes(1)
      expect(t.loudness()).toEqual({ kind: 'none' })
      expect(t.notices()).toEqual([])
    },
  )
})

describe('待っている間のオプトアウト', () => {
  it('解析中なら、解析を中止し、補正なしで直ちに始める', async () => {
    const t = setup({}, 1)
    await t.inspected(withTrack)
    await t.optOut()
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.client.terminate).toHaveBeenCalled()
    expect(t.loudness()).toEqual({ kind: 'none' })
    expect(t.video.volume).toBe(1)
    await t.analyzed(loud)
    await t.dataLoaded()
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.loudness()).toEqual({ kind: 'none' })
    expect(t.notices()).toEqual([])
  })

  it('解析後の読み込み待ちなら、補正して直ちに始める', async () => {
    const t = setup({}, 1)
    await t.inspected(withTrack)
    await t.analyzed(loud)
    await t.optOut()
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.loudness()).toEqual({ kind: 'measured', lufs: loud.lufs })
    expect(t.video.volume).toBeCloseTo(0.5)
    await t.dataLoaded()
    expect(t.play).toHaveBeenCalledTimes(1)
  })

  it('調査中にオプトアウトして戻しても、このセッションでは解析しない', async () => {
    const t = setup()
    await t.optOut()
    await t.optOut(true)
    await t.inspected(withTrack)
    expect(t.client.analyze).not.toHaveBeenCalled()
    expect(t.loudness()).toEqual({ kind: 'none' })
    expect(t.play).toHaveBeenCalledTimes(1)
  })

  it('オプトアウトを解除しても、始まったセッションには影響しない', async () => {
    const t = setup({ analyzeLoudness: false })
    await t.inspected(withTrack)
    await t.optOut(true)
    expect(t.client.analyze).not.toHaveBeenCalled()
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(t.loudness()).toEqual({ kind: 'none' })
  })
})

describe('長さが記録されていないファイル', () => {
  const unknown = Number.POSITIVE_INFINITY
  const measured = (t: ReturnType<typeof setup>) => t.store.get().session?.measuredDuration

  it('長さが分かっていれば、調べない', async () => {
    const t = setup()
    await t.inspected(withTrack)
    expect(t.client.measureDuration).not.toHaveBeenCalled()
    expect(measured(t)).toBeNull()
    await t.analyzed(loud)
    expect(t.client.terminate).toHaveBeenCalled()
  })

  it.each([
    ['オプトアウト中', { analyzeLoudness: false }, withTrack],
    ['音声がないとき', {}, withoutAudio],
  ])('%sは、長さが決まるのを待たずに始め、分かってから Worker を終える', async (_, settings, result) => {
    const t = setup(settings, 0, undefined, unknown)
    await t.inspected(result)
    expect(t.play).toHaveBeenCalledTimes(1)
    expect(measured(t)).toBeNull()
    expect(t.client.terminate).not.toHaveBeenCalled()
    await t.measured(12)
    expect(measured(t)).toBe(12)
    expect(t.client.terminate).toHaveBeenCalled()
    expect(t.play).toHaveBeenCalledTimes(1)
  })

  it('解析中にオプトアウトしたら、長さが決まる前でもすぐに始め、進み具合を示さない', async () => {
    const t = setup({}, 0, undefined, unknown)
    await t.inspected(withTrack)
    t.progress(0.2)
    await t.optOut()
    expect(t.play).toHaveBeenCalledTimes(1)
    t.progress(0.4)
    expect(t.loudness()).toEqual({ kind: 'none' })
    await t.measured(null)
    expect(measured(t)).toBeNull()
    expect(t.client.terminate).toHaveBeenCalled()
  })

  it('切り替えたら、長さが決まるのを待たずに Worker を終える', async () => {
    const t = setup({ analyzeLoudness: false }, 0, undefined, unknown)
    await t.inspected(withTrack)
    t.lifetime.abort()
    expect(t.client.terminate).toHaveBeenCalled()
  })
})

describe('切り替え', () => {
  it('解析を中止し、前のセッションの完了通知は何も変えない', async () => {
    const t = setup()
    await t.inspected(withTrack)
    t.lifetime.abort()
    addCandidate(t.store, 'next.mp4')
    t.store.acceptCandidate()
    const before = t.store.get()
    expect(t.client.terminate).toHaveBeenCalled()
    t.progress(0.9)
    await t.analyzed(loud)
    expect(t.store.get()).toBe(before)
    expect(t.play).not.toHaveBeenCalled()
  })

  it('調査中に切り替えても、同じになる', async () => {
    const t = setup()
    await settle()
    t.lifetime.abort()
    await t.inspected(unplayableAudio)
    expect(t.client.terminate).toHaveBeenCalled()
    expect(t.play).not.toHaveBeenCalled()
    expect(t.notices()).toEqual([])
  })
})

describe('自動再生の拒否', () => {
  it('準備をやり直さず、再生ボタンを待つ', async () => {
    const t = setup()
    t.play.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'))
    await t.inspected(withTrack)
    await t.analyzed(loud)
    await t.finished
    expect(t.store.get().session?.phase).toBe('blocked')
    expect(t.video.volume).toBeCloseTo(0.5)
    expect(t.play).toHaveBeenCalledTimes(1)
  })
})
