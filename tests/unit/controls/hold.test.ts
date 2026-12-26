import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LongPress } from '@/controls/hold'
import { createPlayer } from './fakes'

const longPress = 500

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

/** 長押しと判定されるまで押したままにする。 */
function hold(press: LongPress) {
  press.start()
  vi.advanceTimersByTime(longPress)
}

describe('長押しは、始めた操作だけが終えられる', () => {
  it('切り替え前に始めた長押しを離しても、新しい動画の長押しは続く', () => {
    const { commands, open } = createPlayer()
    const [space, mouse] = [new LongPress(commands), new LongPress(commands)]
    const before = open('playing')
    hold(space)
    expect(before.playbackRate).toBe(2)
    const after = open('playing')
    hold(mouse)
    expect(after.playbackRate).toBe(2)
    expect(space.release()).toBe('long')
    expect(after.playbackRate).toBe(2)
    expect(mouse.release()).toBe('long')
    expect(after.playbackRate).toBe(1)
  })

  it('長押しの途中で始めた別の長押しを離しても、先の長押しは続く', () => {
    const { commands, open } = createPlayer()
    const [space, mouse] = [new LongPress(commands), new LongPress(commands)]
    const video = open('paused')
    hold(space)
    hold(mouse)
    mouse.release()
    expect(video).toMatchObject({ playbackRate: 2, paused: false })
    space.release()
    expect(video).toMatchObject({ playbackRate: 1, paused: true })
  })

  it('長押しを終えた後に始まった別の長押しは、前の操作を離しても続く', () => {
    const { commands, open } = createPlayer()
    const [space, mouse] = [new LongPress(commands), new LongPress(commands)]
    const video = open('playing')
    hold(space)
    commands.togglePlay()
    commands.togglePlay()
    expect(video.playbackRate).toBe(1)
    hold(mouse)
    space.release()
    expect(video.playbackRate).toBe(2)
    mouse.release()
    expect(video.playbackRate).toBe(1)
  })
})

describe('操作を受け付けるセッション', () => {
  it('動画やファイルを持ち続けないよう、識別子だけを返す', () => {
    const { store, commands, open, setPhase } = createPlayer()
    expect(commands.operable()).toBeNull()
    open('preparing')
    expect(commands.operable()).toBeNull()
    setPhase('playing')
    expect(commands.operable()).toBe(store.get().session?.id)
  })
})
