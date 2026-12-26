// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterFullscreen, exitFullscreen, isFullscreen } from '@/playback/fullscreen'

const page = document.documentElement

afterEach(() => {
  // jsdom は全画面の API を持たないため、加えたものを消せば元に戻る。
  for (const name of ['fullscreenElement', 'exitFullscreen']) Reflect.deleteProperty(document, name)
  Reflect.deleteProperty(page, 'requestFullscreen')
})

describe('標準の全画面 API がない環境', () => {
  it('全画面と判定せず、終了を求められても例外を出さない', () => {
    expect('fullscreenElement' in document).toBe(false)
    expect('exitFullscreen' in document).toBe(false)
    expect(isFullscreen()).toBe(false)
    expect(exitFullscreen).not.toThrow()
  })

  it('webkitEnterFullscreen だけがあれば、映像を全画面にする', () => {
    const webkitEnterFullscreen = vi.fn()
    enterFullscreen({ webkitEnterFullscreen } as unknown as HTMLVideoElement)
    expect(webkitEnterFullscreen).toHaveBeenCalledTimes(1)
    enterFullscreen({} as HTMLVideoElement)
  })
})

describe('標準の全画面 API がある環境', () => {
  it('ページ全体を全画面にし、全画面のときだけ終える', () => {
    const requestFullscreen = vi.fn(async () => {})
    const exit = vi.fn(async () => {})
    let element: Element | null = null
    Object.assign(page, { requestFullscreen })
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => element })
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exit })

    const webkitEnterFullscreen = vi.fn()
    enterFullscreen({ webkitEnterFullscreen } as unknown as HTMLVideoElement)
    expect(requestFullscreen).toHaveBeenCalledTimes(1)
    expect(webkitEnterFullscreen).not.toHaveBeenCalled()

    expect(isFullscreen()).toBe(false)
    exitFullscreen()
    expect(exit).not.toHaveBeenCalled()
    element = page
    expect(isFullscreen()).toBe(true)
    exitFullscreen()
    expect(exit).toHaveBeenCalledTimes(1)
  })
})
