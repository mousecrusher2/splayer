import { describe, expect, it } from 'vitest'
import { clampTime, durationOf, isAtEnd } from '@/playback/position'

const unknown = Number.POSITIVE_INFINITY
const video = (duration: number, currentTime = 0) =>
  ({ duration, currentTime, ended: false }) as HTMLVideoElement

describe('全体の長さ', () => {
  it.each([
    ['ブラウザが長さを知っていれば、それを使う', 100, 99, 100],
    ['ブラウザが知らなければ、調べた長さを使う', unknown, 99, 99],
    ['どちらも分からなければ、無限大にする', unknown, null, unknown],
    ['まだ読み込めていなければ、0 にする', Number.NaN, 99, 0],
  ])('%s', (_, duration, measuredDuration, expected) => {
    expect(durationOf({ video: video(duration), measuredDuration })).toBe(expected)
  })

  it('シーク先を、0 から全体の長さまでに収める', () => {
    const session = { video: video(unknown), measuredDuration: 99 }
    expect([-1, 50, 120].map((seconds) => clampTime(session, seconds))).toEqual([0, 50, 99])
  })

  it('ブラウザが長さを知らない間は、末尾にいるとみなさない', () => {
    expect(isAtEnd(video(unknown, 99))).toBe(false)
    expect(isAtEnd(video(99, 99))).toBe(true)
  })
})
