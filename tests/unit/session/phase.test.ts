import { describe, expect, it } from 'vitest'
import { nextPhase, type PhaseEvent } from '@/session/phase'
import type { Phase } from '@/session/types'

const phases: Phase[] = ['preparing', 'blocked', 'playing', 'paused', 'ended']
const play: PhaseEvent = { type: 'play' }
const rejected: PhaseEvent = { type: 'play-rejected' }
const pause: PhaseEvent = { type: 'pause', atEnd: false }
const pauseAtEnd: PhaseEvent = { type: 'pause', atEnd: true }
const ended: PhaseEvent = { type: 'ended', heldWhilePaused: false }
const endedInHold: PhaseEvent = { type: 'ended', heldWhilePaused: true }
const stepBack: PhaseEvent = { type: 'step-back' }

const allowed: [Phase, PhaseEvent, Phase][] = [
  ['preparing', play, 'playing'],
  ['preparing', rejected, 'blocked'],
  ['blocked', play, 'playing'],
  ['playing', pause, 'paused'],
  ['paused', play, 'playing'],
  ['playing', ended, 'ended'],
  ['playing', endedInHold, 'paused'],
  ['ended', play, 'playing'],
  ['ended', stepBack, 'paused'],
]

describe('Phase の遷移', () => {
  it.each(allowed)('%s で %j を受けると %s になる', (phase, event, next) => {
    expect(nextPhase(phase, event)).toBe(next)
  })

  it('許されない遷移では、元の状態のままになる', () => {
    for (const phase of phases) {
      for (const event of [play, rejected, pause, pauseAtEnd, ended, endedInHold, stepBack]) {
        if (allowed.some(([from, trigger]) => from === phase && trigger === event)) continue
        expect([phase, event, nextPhase(phase, event)]).toEqual([phase, event, phase])
      }
    }
  })

  it.each(phases)('%s でメディアのエラーが起きると、ファイルを開いていない状態に戻る', (phase) => {
    expect(nextPhase(phase, { type: 'error' })).toBeNull()
  })

  const run = (phase: Phase, ...events: PhaseEvent[]) =>
    events.reduce<Phase | null>((current, event) => current && nextPhase(current, event), phase)

  it('末尾で pause、ended の順に届くと ended になる', () => {
    expect(run('playing', pauseAtEnd, ended)).toBe('ended')
  })

  it('一時停止中に末尾へシークすると、paused のままになる', () => {
    expect(run('playing', pause, ended)).toBe('paused')
    expect(run('paused', pauseAtEnd, ended)).toBe('paused')
  })
})
