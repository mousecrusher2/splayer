import { describe, expect, it } from 'vitest'
import { validateSelection } from '@/input/validate-selection'

const files = (...names: string[]) => names.map((name) => new File([], name))
const nothing = { candidate: false, session: false }
const playing = { candidate: false, session: true }
const checking = { candidate: true, session: false }
const checkingWhilePlaying = { candidate: true, session: true }
const everyState = [nothing, playing, checking, checkingWhilePlaying]

describe('指定の扱い', () => {
  it.each([
    ['メディアが2つ', ['a.mp4', 'b.webm']],
    ['メディアが2つと動画データ', ['a.mp4', 'b.webm', 'a.ja.vtt']],
    ['.info.json が2つ', ['a.mp4', 'a.info.json', 'b.info.json']],
    ['メディアのない .info.json が2つ', ['a.info.json', 'b.info.json']],
  ])('%s なら、何も適用しない', (_, names) => {
    for (const state of everyState) {
      expect(validateSelection(files(...names), state)).toEqual({ kind: 'reject', reason: 'multiple-media' })
    }
  })

  it('メディアが1つなら、一緒に指定されたデータとともに切り替える', () => {
    const [subtitle, media, info, description, thumbnail, board] = files(
      'a.ja.vtt',
      'a.mp4',
      'a.info.json',
      'a.description',
      'a.webp',
      'a.mhtml',
    )
    for (const state of everyState) {
      expect(validateSelection([subtitle!, media!, info!, description!, thumbnail!, board!], state)).toEqual({
        kind: 'switch',
        media,
        data: [
          { kind: 'subtitle', file: subtitle },
          { kind: 'info', file: info },
          { kind: 'thumbnail', file: thumbnail },
          { kind: 'storyboard', file: board },
        ],
      })
    }
  })

  it('メディアだけでも切り替える', () => {
    const [media] = files('a.mp4')
    expect(validateSelection([media!], playing)).toEqual({ kind: 'switch', media, data: [] })
  })

  it('データだけなら、確かめている途中のメディアに加える', () => {
    const [subtitle] = files('a.ja.vtt')
    const data = [{ kind: 'subtitle', file: subtitle }]
    expect(validateSelection([subtitle!], checking)).toEqual({ kind: 'add', target: 'candidate', data })
    expect(validateSelection([subtitle!], checkingWhilePlaying)).toEqual({
      kind: 'add',
      target: 'candidate',
      data,
    })
  })

  it('データだけなら、開いているメディアに加える', () => {
    const [first, second] = files('a.ja.vtt', 'a.ja.vtt')
    expect(validateSelection([first!, second!], playing)).toEqual({
      kind: 'add',
      target: 'session',
      data: [
        { kind: 'subtitle', file: first },
        { kind: 'subtitle', file: second },
      ],
    })
  })

  it('データだけで、メディアを開いていなければ拒否する', () => {
    expect(validateSelection(files('a.ja.vtt'), nothing)).toEqual({ kind: 'reject', reason: 'no-media' })
    expect(validateSelection(files('a.description', 'a.jpg'), nothing)).toEqual({
      kind: 'reject',
      reason: 'no-media',
    })
  })

  it('無視するファイルだけなら、何もしない', () => {
    for (const state of everyState) {
      expect(validateSelection(files('a.description', 'a.live_chat.json'), state)).toEqual({ kind: 'ignore' })
      expect(validateSelection([], state)).toEqual({ kind: 'ignore' })
    }
  })
})
