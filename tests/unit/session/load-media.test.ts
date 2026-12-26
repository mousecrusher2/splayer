// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMedia } from '@/session/load-media'

const windows = { platform: 'Win32', maxTouchPoints: 10 }
/** iPad の Safari は、既定では Mac と名乗る。 */
const appleTouch = [
  ['iPhone', { platform: 'iPhone', maxTouchPoints: 5 }],
  ['iPad', { platform: 'MacIntel', maxTouchPoints: 5 }],
] as const
const others = [
  ['Windows', windows],
  ['Mac', { platform: 'MacIntel', maxTouchPoints: 0 }],
  ['Android', { platform: 'Linux armv81', maxTouchPoints: 5 }],
] as const

/** 読み込みを始め、決まった結果を `result` に記録する。決まるまでは `undefined`。 */
function load(navigator: Readonly<{ platform: string; maxTouchPoints: number }>) {
  vi.stubGlobal('navigator', navigator)
  const { video, playable } = loadMedia(new File(['media'], 'video.mp4'))
  let result: boolean | undefined
  void playable.then((value) => {
    result = value
  })
  return {
    async send(type: string) {
      video.dispatchEvent(new Event(type))
      await vi.advanceTimersByTimeAsync(0)
    },
    result: () => result,
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  URL.createObjectURL = () => 'blob:media'
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe.each(others)('%s', (_, navigator) => {
  it('メタデータだけでは、何秒たっても受け入れない', async () => {
    const media = load(navigator)
    await media.send('loadedmetadata')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(media.result()).toBeUndefined()
    await media.send('error')
    expect(media.result()).toBe(false)
  })

  it('loadeddata が遅れて届けば、その時点で受け入れる', async () => {
    const media = load(navigator)
    await media.send('loadedmetadata')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(media.result()).toBeUndefined()
    await media.send('loadeddata')
    expect(media.result()).toBe(true)
  })
})

describe.each(appleTouch)('%s', (_, navigator) => {
  it('再生前に loadeddata が届かなくても、メタデータから3秒で受け入れる', async () => {
    const media = load(navigator)
    await vi.advanceTimersByTimeAsync(10_000)
    await media.send('loadedmetadata')
    await vi.advanceTimersByTimeAsync(2999)
    expect(media.result()).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(media.result()).toBe(true)
  })

  it('3秒以内に error が届けば、受け入れない', async () => {
    const media = load(navigator)
    await media.send('loadedmetadata')
    await media.send('error')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(media.result()).toBe(false)
  })
})
