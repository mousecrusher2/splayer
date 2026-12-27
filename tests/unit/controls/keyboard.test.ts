// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Commands } from '@/controls/commands'
import { watchKeyboard } from '@/controls/keyboard'

type Init = KeyboardEventInit
const lifetimes: AbortController[] = []
let fullscreen: Element | null = null
/** 始めた長押しを表す値。 */
const hold = { rate: 1, wasPaused: false }

/** 呼ばれたコマンドを、名前と引数の並びとして記録する。 */
function setup({ mac = false, operable = true } = {}) {
  const calls: unknown[][] = []
  const commands = new Proxy({} as Commands, {
    get:
      (_, name) =>
      (...args: unknown[]) => {
        if (name === 'operable') return operable ? 1 : null
        calls.push([name, ...args])
        return name === 'beginHold' ? hold : undefined
      },
  })
  const lifetime = new AbortController()
  lifetimes.push(lifetime)
  watchKeyboard({ commands, signal: lifetime.signal, mac })
  const send = (type: string, key: string, init: Init = {}) => {
    const event = new KeyboardEvent(type, { key, bubbles: true, cancelable: true, ...init })
    ;(document.activeElement ?? document.body).dispatchEvent(event)
    return event
  }
  return {
    calls,
    press: (key: string, init?: Init) => send('keydown', key, init),
    release: (key: string, init?: Init) => send('keyup', key, init),
  }
}

/** `render` で作った部品にフォーカスを置く。 */
function focus(html: string, selector: string) {
  document.body.innerHTML = html
  const element = document.querySelector<HTMLElement>(selector)
  element?.focus()
  expect(document.activeElement).toBe(element)
  return element as HTMLElement
}
const settingsPanel = '<div data-native-keys><input type="checkbox"><button>＋</button></div>'

beforeEach(() => {
  vi.useFakeTimers()
  fullscreen = null
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullscreen })
})
afterEach(() => {
  for (const lifetime of lifetimes.splice(0)) lifetime.abort()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('FR-019 の表', () => {
  it.each<[string, unknown[]]>([
    ['k', ['togglePlay']],
    ['ArrowLeft', ['seekBy', -5]],
    ['ArrowRight', ['seekBy', 5]],
    ['j', ['seekBy', -10]],
    ['l', ['seekBy', 10]],
    ['0', ['seekToFraction', 0]],
    ...Array.from({ length: 9 }, (_, i): [string, unknown[]] => [
      `${i + 1}`,
      ['seekToFraction', (i + 1) / 10],
    ]),
    ['Home', ['seekToFraction', 0]],
    ['End', ['seekToFraction', 1]],
    [',', ['stepFrame', -1]],
    ['.', ['stepFrame', 1]],
    ['<', ['stepRate', -1]],
    ['>', ['stepRate', 1]],
    ['ArrowUp', ['stepVolume', 1]],
    ['ArrowDown', ['stepVolume', -1]],
    ['m', ['toggleMute']],
    ['c', ['toggleCaptions']],
    ['f', ['toggleFullscreen']],
    ['?', ['showKeyHelp']],
  ])('%s', (key, expected) => {
    const { calls, press } = setup()
    const event = press(key)
    expect(calls).toEqual([expected])
    expect(event.defaultPrevented).toBe(true)
  })

  it('英字は、大文字と小文字を区別しない', () => {
    const { calls, press } = setup()
    for (const key of ['K', 'J', 'L', 'M', 'C', 'F']) press(key, { shiftKey: true })
    expect(calls).toEqual([
      ['togglePlay'],
      ['seekBy', -10],
      ['seekBy', 10],
      ['toggleMute'],
      ['toggleCaptions'],
      ['toggleFullscreen'],
    ])
  })

  it('< > ? は、配列によらず入力された文字で判定する', () => {
    const { calls, press } = setup()
    press('<', { code: 'IntlBackslash' })
    press('>', { code: 'IntlBackslash', shiftKey: true })
    press('?', { code: 'Minus', shiftKey: true })
    // 同じ位置のキーでも、入力された文字が違えば、その文字の操作になる。
    press(',', { code: 'Comma' })
    expect(calls).toEqual([['stepRate', -1], ['stepRate', 1], ['showKeyHelp'], ['stepFrame', -1]])
  })

  it('表にないキーは、ブラウザに任せる', () => {
    const { calls, press } = setup()
    for (const key of ['a', 'Tab', 'Enter', 'F5', 'Shift', 'Process']) {
      expect(press(key).defaultPrevented).toBe(false)
    }
    expect(calls).toEqual([])
  })
})

describe('チャプターの移動と修飾キー', () => {
  it('Mac 以外では Ctrl と矢印で移動する', () => {
    const { calls, press } = setup()
    press('ArrowLeft', { ctrlKey: true })
    press('ArrowRight', { ctrlKey: true })
    expect(calls).toEqual([
      ['chapter', -1],
      ['chapter', 1],
    ])
    expect(press('ArrowLeft', { altKey: true }).defaultPrevented).toBe(false)
    expect(calls).toHaveLength(2)
  })

  it('Mac では ⌥ と矢印で移動する', () => {
    const { calls, press } = setup({ mac: true })
    press('ArrowLeft', { altKey: true })
    press('ArrowRight', { altKey: true })
    expect(calls).toEqual([
      ['chapter', -1],
      ['chapter', 1],
    ])
    expect(press('ArrowLeft', { ctrlKey: true }).defaultPrevented).toBe(false)
    expect(calls).toHaveLength(2)
  })

  it('Ctrl、Alt、Meta が押されているほかのキーは、ブラウザに任せる', () => {
    const { calls, press } = setup()
    for (const init of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
      for (const key of ['f', 'l', '0', ' ', 'c', 'ArrowUp']) {
        expect(press(key, init).defaultPrevented).toBe(false)
      }
    }
    expect(press('ArrowLeft', { ctrlKey: true, altKey: true }).defaultPrevented).toBe(false)
    expect(calls).toEqual([])
  })
})

describe('押しっぱなし', () => {
  it('シークと音量だけを繰り返す', () => {
    const { calls, press } = setup()
    for (const key of ['ArrowLeft', 'ArrowRight', 'j', 'l', 'ArrowUp', 'ArrowDown']) {
      press(key, { repeat: true })
    }
    expect(calls).toHaveLength(6)
    for (const key of ['k', ',', '.', '<', '>', 'm', 'c', 'f', '?']) {
      expect(press(key, { repeat: true }).defaultPrevented).toBe(true)
    }
    expect(calls).toHaveLength(6)
  })
})

describe('Space', () => {
  it('500 ms 未満で離すと、再生と一時停止を切り替える', () => {
    const { calls, press, release } = setup()
    press(' ')
    vi.advanceTimersByTime(499)
    expect(calls).toEqual([])
    release(' ')
    vi.advanceTimersByTime(1000)
    expect(calls).toEqual([['togglePlay']])
  })

  it('500 ms 以上押すと長押しになり、離しても切り替えない', () => {
    const { calls, press, release } = setup()
    press(' ')
    press(' ', { repeat: true })
    vi.advanceTimersByTime(500)
    press(' ', { repeat: true })
    expect(calls).toEqual([['beginHold']])
    release(' ')
    expect(calls).toEqual([['beginHold'], ['endHold', hold]])
  })

  it('ウィンドウがフォーカスを失ったら長押しを終え、その後に離しても何もしない', () => {
    const { calls, press, release } = setup()
    press(' ')
    vi.advanceTimersByTime(600)
    window.dispatchEvent(new Event('blur'))
    release(' ')
    expect(calls).toEqual([['beginHold'], ['endHold', hold]])

    press(' ')
    window.dispatchEvent(new Event('blur'))
    vi.advanceTimersByTime(600)
    release(' ')
    expect(calls).toHaveLength(2)
  })

  it('準備中に押し始めたら、離しても何もしない', () => {
    const { calls, press, release } = setup({ operable: false })
    press(' ')
    release(' ')
    press(' ')
    vi.advanceTimersByTime(600)
    release(' ')
    expect(calls).toEqual([])
  })

  it('Tab キーで選んだボタンにフォーカスがあれば、そのボタンに任せる', () => {
    const button = focus('<button>ミュート</button>', 'button')
    const matches = button.matches.bind(button)
    vi.spyOn(button, 'matches').mockImplementation((selector) =>
      selector === ':focus-visible' ? true : matches(selector),
    )
    const { calls, press, release } = setup()
    expect(press(' ').defaultPrevented).toBe(false)
    vi.advanceTimersByTime(600)
    expect(press(' ', { repeat: true }).defaultPrevented).toBe(false)
    expect(release(' ').defaultPrevented).toBe(false)
    expect(calls).toEqual([])
    // ほかのキーは、フォーカスの位置によらず動く。
    press('l')
    expect(calls).toEqual([['seekBy', 10]])
  })
})

describe('Esc', () => {
  it('全画面なら全画面だけを終え、部品に渡さない', () => {
    fullscreen = document.documentElement
    const { calls, press } = setup()
    const received = vi.fn()
    document.addEventListener('keydown', received)
    expect(press('Escape').defaultPrevented).toBe(true)
    expect(calls).toEqual([['exitFullscreen']])
    // 押したままの間に全画面が終わっても、続く繰り返しでメニューを閉じない。
    fullscreen = null
    press('Escape', { repeat: true })
    expect(received).not.toHaveBeenCalled()
    document.removeEventListener('keydown', received)
  })

  it('全画面でなければ、開いているメニューや一覧に渡す', () => {
    const { calls, press } = setup()
    const received = vi.fn()
    document.addEventListener('keydown', received)
    expect(press('Escape').defaultPrevented).toBe(false)
    expect(calls).toEqual([])
    expect(received).toHaveBeenCalledTimes(1)
    document.removeEventListener('keydown', received)
  })
})

describe('設定画面の中にフォーカスがあるとき', () => {
  it('全画面の Esc も含め、すべてのキーを部品とブラウザに任せる', () => {
    focus(settingsPanel, 'input')
    fullscreen = document.documentElement
    const { calls, press } = setup()
    for (const key of ['Escape', 'k', 'ArrowLeft', '5', ' ', '?']) {
      expect(press(key).defaultPrevented).toBe(false)
    }
    vi.advanceTimersByTime(600)
    expect(calls).toEqual([])
  })

  it('長押しの途中でフォーカスが移っても、離したら終える', () => {
    const { calls, press, release } = setup()
    press(' ')
    vi.advanceTimersByTime(600)
    focus(settingsPanel, 'input')
    release(' ')
    expect(calls).toEqual([['beginHold'], ['endHold', hold]])
  })

  it('フォーカスが外に出れば、表のとおりに動く', () => {
    focus(settingsPanel, 'button').blur()
    const { calls, press } = setup()
    press('5')
    expect(calls).toEqual([['seekToFraction', 0.5]])
  })
})

it('処理したキーは、部品に渡さない', () => {
  focus('<div role="slider" tabindex="0"></div>', '[role=slider]')
  const received = vi.fn()
  document.querySelector('[role=slider]')?.addEventListener('keydown', received)
  const { calls, press } = setup()
  press('ArrowRight')
  expect(calls).toEqual([['seekBy', 5]])
  expect(received).not.toHaveBeenCalled()
})
