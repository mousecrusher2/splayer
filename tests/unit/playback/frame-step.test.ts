import { describe, expect, it } from 'vitest'
import { pauseTarget, stepTarget } from '@/playback/frame-step'

const film = 24000 / 1001
/** `number` 番のフレームの中央。 */
const center = (number: number, fps = film) => (number + 0.5) / fps
const start = (number: number, fps = film) => number / fps
const known = (videoFps: number) => ({ videoFps, dataFps: null })

describe('移動先', () => {
  it.each([film, 30000 / 1001, 30, 60])('%f fps で、隣の番号のフレームの中央へ動かす', (fps) => {
    for (const number of [1, 501, 30000]) {
      const position = { currentTime: start(number, fps) + 0.01, mediaTime: start(number, fps) }
      expect(stepTarget(position, known(fps), 1)).toBeCloseTo(center(number + 1, fps), 9)
      expect(stepTarget(position, known(fps), -1)).toBeCloseTo(center(number - 1, fps), 9)
    }
  })

  it('mediaTime がフレームの開始なら、丸めの誤差があっても番号を取り違えない', () => {
    // WebM の時刻は 1 ms 単位に丸められる。
    for (const error of [-0.0005, 0.0005]) {
      const position = { currentTime: start(501) + 0.02, mediaTime: start(501) + error }
      expect(stepTarget(position, known(film), 1)).toBeCloseTo(center(502), 9)
    }
  })

  it('mediaTime がシーク先の時刻なら、その時刻を含むフレームから数える', () => {
    // Firefox はシークの後に、フレームの開始ではなくシーク先の時刻を返す。四捨五入すると1つ先になる。
    const target = start(501) + 0.9 / film
    expect(stepTarget({ currentTime: target, mediaTime: target }, known(film), 1)).toBeCloseTo(center(502), 9)
    // フレームの境界へのシークは、わずかに手前の時刻になっても、後のフレームとして数える。
    const boundary = start(501) - 0.0004
    expect(stepTarget({ currentTime: boundary, mediaTime: boundary }, known(film), 1)).toBeCloseTo(
      center(502),
      9,
    )
  })

  it('続けて動かしても、番号が1つずつ変わる', () => {
    let time = center(501)
    for (let number = 502; number < 520; number += 1) {
      time = stepTarget({ currentTime: time, mediaTime: time }, known(film), 1)
      expect(time).toBeCloseTo(center(number), 9)
    }
  })

  it('mediaTime が古いか分からなければ、現在位置から番号を求める', () => {
    const currentTime = start(501) + 0.03
    for (const mediaTime of [currentTime - 0.26, currentTime + 0.26, null]) {
      expect(stepTarget({ currentTime, mediaTime }, known(film), 1)).toBeCloseTo(center(502), 9)
    }
    // 0.25 秒までは、mediaTime を使う。
    expect(stepTarget({ currentTime, mediaTime: start(496) }, known(film), 1)).toBeCloseTo(center(497), 9)
  })
})

describe('フレームレートの採用順', () => {
  const position = { currentTime: 10, mediaTime: 10 }

  it('動画本体から求めた値を、.info.json の値より優先する', () => {
    const both = stepTarget(position, { videoFps: film, dataFps: 24 }, 1)
    expect(both).toBe(stepTarget(position, known(film), 1))
  })

  it('動画本体から求められなければ、現在位置から1フレーム分だけ動かす', () => {
    const rates = { videoFps: null, dataFps: 25 }
    expect(stepTarget(position, rates, 1)).toBeCloseTo(10.04, 9)
    expect(stepTarget(position, rates, -1)).toBeCloseTo(9.96, 9)
  })

  it('どちらもなければ、1/30 秒動かす', () => {
    const rates = { videoFps: null, dataFps: null }
    expect(stepTarget(position, rates, 1)).toBeCloseTo(10 + 1 / 30, 9)
    expect(stepTarget(position, rates, -1)).toBeCloseTo(10 - 1 / 30, 9)
  })
})

describe('一時停止したときに揃える位置', () => {
  it('表示しているフレームの中央にする', () => {
    expect(pauseTarget({ currentTime: start(501) + 0.06, mediaTime: start(501) }, film)).toBeCloseTo(
      center(501),
      9,
    )
  })

  it('mediaTime と現在位置の差が 0.25 秒を超えるか、mediaTime が分からなければ揃えない', () => {
    expect(pauseTarget({ currentTime: 10, mediaTime: 9.74 }, film)).toBeNull()
    expect(pauseTarget({ currentTime: 10, mediaTime: null }, film)).toBeNull()
  })

  it('動画本体からフレームレートを求められなければ揃えない', () => {
    expect(pauseTarget({ currentTime: 10, mediaTime: 10 }, null)).toBeNull()
  })
})
