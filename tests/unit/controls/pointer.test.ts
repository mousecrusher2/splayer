// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AutoHide } from '@/controls/auto-hide'
import { watchPointer } from '@/controls/pointer'
import { createPlayer } from './fakes'

const doubleWait = 300
const lifetimes: AbortController[] = []

/** 幅 1000 の表示領域と、その操作。 */
function setup() {
  const player = createPlayer()
  const autoHide = new AutoHide()
  const surface = document.createElement('div')
  surface.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 500)
  surface.setPointerCapture = () => {}
  const lifetime = new AbortController()
  lifetimes.push(lifetime)
  watchPointer(surface, {
    commands: player.commands,
    store: player.store,
    autoHide,
    signal: lifetime.signal,
  })
  const send = (type: string, pointerType: string, clientX: number) =>
    surface.dispatchEvent(new PointerEvent(type, { pointerType, clientX, isPrimary: true, button: 0 }))
  return {
    ...player,
    controlsVisible: autoHide.isVisible,
    press: (clientX = 900) => send('pointerdown', 'touch', clientX),
    release: (clientX = 900) => send('pointerup', 'touch', clientX),
    tap(clientX = 900) {
      send('pointerdown', 'touch', clientX)
      send('pointerup', 'touch', clientX)
    },
    click() {
      send('pointerdown', 'mouse', 500)
      send('pointerup', 'mouse', 500)
    },
  }
}

beforeEach(() => {
  vi.stubGlobal(
    'DOMRect',
    class {
      left: number
      width: number
      constructor(left: number, _top: number, width: number) {
        this.left = left
        this.width = width
      }
    },
  )
  vi.useFakeTimers()
})
afterEach(() => {
  for (const lifetime of lifetimes.splice(0)) lifetime.abort()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('ダブルタップ', () => {
  it('同じ側の2回で、設定した秒数だけ動く', () => {
    const t = setup()
    const video = t.open('playing', 50)
    t.tap()
    t.tap()
    expect(video.currentTime).toBe(60)
    vi.advanceTimersByTime(doubleWait + 1)
    t.tap(100)
    t.tap(100)
    expect(video.currentTime).toBe(50)
  })

  it('待機中に2回目を押し、再生が始まってから離しても、動かない', () => {
    const t = setup()
    const video = t.open('preparing', 0)
    t.tap()
    expect(t.controlsVisible()).toBe(false)
    t.press()
    t.setPhase('playing')
    t.release()
    expect(video.currentTime).toBe(0)
    // シークにしなくても、操作部の表示は切り替える。
    expect(t.controlsVisible()).toBe(true)
  })

  it('待機中の1回目と、再生が始まってからの2回目を組み合わせない', () => {
    const t = setup()
    const video = t.open('preparing', 0)
    t.tap()
    t.setPhase('playing')
    t.tap()
    expect(video.currentTime).toBe(0)
    expect(t.controlsVisible()).toBe(true)
    // 2回とも再生が始まってからなら、組み合わせる。
    t.tap()
    expect(video.currentTime).toBe(10)
  })

  it('待機中は、続けてタップしても、1回ごとに操作部の表示を切り替える', () => {
    const t = setup()
    t.open('preparing', 0)
    t.tap()
    expect(t.controlsVisible()).toBe(false)
    t.tap()
    expect(t.controlsVisible()).toBe(true)
  })

  it('切り替え前の1回目と、新しい動画での2回目を組み合わせない', () => {
    const t = setup()
    t.open('playing', 50)
    t.tap()
    const video = t.open('playing', 20)
    t.tap()
    expect(video.currentTime).toBe(20)
  })
})

describe('ダブルクリックを待つクリック', () => {
  it.each(['ended', 'blocked'] as const)('%s では、300 ms 待ってから再生する', (phase) => {
    const t = setup()
    const video = t.open(phase, phase === 'ended' ? 100 : 0)
    t.click()
    vi.advanceTimersByTime(doubleWait - 1)
    expect(video.play).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(video.play).toHaveBeenCalledTimes(1)
  })

  it('待つ間に別の動画に切り替わったら、新しい動画の再生を止めない', () => {
    const t = setup()
    const before = t.open('ended', 100)
    t.click()
    const after = t.open('playing', 0)
    vi.advanceTimersByTime(doubleWait * 2)
    expect(after.pause).not.toHaveBeenCalled()
    expect(before.play).not.toHaveBeenCalled()
  })

  it.each(['ended', 'blocked'] as const)(
    '%s で待つ間に切り替わったら、新しい動画の拒否された再生を始めない',
    (phase) => {
      const t = setup()
      t.open(phase, phase === 'ended' ? 100 : 0)
      t.click()
      const after = t.open('blocked', 0)
      vi.advanceTimersByTime(doubleWait * 2)
      expect(after.play).not.toHaveBeenCalled()
    },
  )
})
