import { keyDescriptions } from '@/components/messages'
import { isFullscreen } from '@/playback/fullscreen'
import type { Commands } from './commands'
import { LongPress } from './hold'

type Run = (commands: Commands) => void

/** FR-019 の表の1行。キー操作の一覧も、この表から作る。 */
type Row = Readonly<{
  description: string
  /** `event.key` の値と動作。英字は小文字で書く。動作がないものは `watchKeyboard` で扱う。 */
  keys: readonly (readonly [key: string, run?: Run])[]
  /** 一覧に示すキーの名前。省いたら `keys` から作る。 */
  label?: string
  /** 押しっぱなしの繰り返しを受け付けるか。 */
  repeats?: boolean
  /** `Ctrl`(Mac は `⌥`)と一緒に押す。 */
  modified?: boolean
}>

const digits = Array.from({ length: 9 }, (_, index) => index + 1)

const rows: readonly Row[] = [
  { description: keyDescriptions.space, keys: [[' ']] },
  { description: keyDescriptions.togglePlay, keys: [['k', (c) => c.togglePlay()]] },
  {
    description: keyDescriptions.seek5,
    repeats: true,
    keys: [
      ['ArrowLeft', (c) => c.seekBy(-5)],
      ['ArrowRight', (c) => c.seekBy(5)],
    ],
  },
  {
    description: keyDescriptions.seek10,
    repeats: true,
    keys: [
      ['j', (c) => c.seekBy(-10)],
      ['l', (c) => c.seekBy(10)],
    ],
  },
  {
    description: keyDescriptions.chapter,
    modified: true,
    keys: [
      ['ArrowLeft', (c) => c.chapter(-1)],
      ['ArrowRight', (c) => c.chapter(1)],
    ],
  },
  { description: keyDescriptions.start, keys: [['0', (c) => c.seekToFraction(0)]] },
  {
    description: keyDescriptions.tenths,
    label: '1〜9',
    keys: digits.map((digit) => [`${digit}`, (c) => c.seekToFraction(digit / 10)]),
  },
  {
    description: keyDescriptions.startAndEnd,
    keys: [
      ['Home', (c) => c.seekToFraction(0)],
      ['End', (c) => c.seekToFraction(1)],
    ],
  },
  {
    description: keyDescriptions.stepFrame,
    keys: [
      [',', (c) => c.stepFrame(-1)],
      ['.', (c) => c.stepFrame(1)],
    ],
  },
  {
    description: keyDescriptions.stepRate,
    keys: [
      ['<', (c) => c.stepRate(-1)],
      ['>', (c) => c.stepRate(1)],
    ],
  },
  {
    description: keyDescriptions.stepVolume,
    repeats: true,
    keys: [
      ['ArrowUp', (c) => c.stepVolume(1)],
      ['ArrowDown', (c) => c.stepVolume(-1)],
    ],
  },
  { description: keyDescriptions.toggleMute, keys: [['m', (c) => c.toggleMute()]] },
  { description: keyDescriptions.toggleCaptions, keys: [['c', (c) => c.toggleCaptions()]] },
  { description: keyDescriptions.toggleFullscreen, keys: [['f', (c) => c.toggleFullscreen()]] },
  { description: keyDescriptions.escape, keys: [['Escape']] },
  { description: keyDescriptions.showKeyHelp, keys: [['?', (c) => c.showKeyHelp()]] },
]

type Binding = Readonly<{ run: Run; repeats: boolean }>

const bindingsOf = (modified: boolean): ReadonlyMap<string, Binding> =>
  new Map(
    rows
      .filter((row) => (row.modified ?? false) === modified)
      .flatMap(({ keys, repeats = false }) =>
        keys.flatMap(([key, run]): [string, Binding][] => (run ? [[key, { run, repeats }]] : [])),
      ),
  )
const plainBindings = bindingsOf(false)
const modifiedBindings = bindingsOf(true)

const keyNames: Readonly<Record<string, string>> = {
  ' ': 'Space',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Escape: 'Esc',
}

/** Mac では、チャプターの移動に `⌥` を使う。 */
export const isMac = (): boolean => /Mac|iPhone|iPad/.test(navigator.platform)

/** キー操作の一覧に示す、キーの名前と動作。 */
export function keyHelp(mac: boolean): readonly Readonly<{ keys: string; description: string }>[] {
  return rows.map(({ keys, label, modified, description }) => {
    const names = label ?? keys.map(([key]) => keyNames[key] ?? key).join(' / ')
    return { keys: modified ? `${mac ? '⌥' : 'Ctrl'} + ${names}` : names, description }
  })
}

/** 設定画面の中にフォーカスがある間は、キーを部品とブラウザに任せる(FR-020)。 */
const isNativeFocus = () => document.activeElement?.closest('[data-native-keys]') != null

/** `Tab` キーで選んだボタンにフォーカスがあるか。 */
function isButtonSelected(): boolean {
  const { activeElement } = document
  return activeElement instanceof HTMLButtonElement && activeElement.matches(':focus-visible')
}

function findBinding(event: KeyboardEvent, mac: boolean): Binding | undefined {
  const { ctrlKey, altKey, metaKey } = event
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
  if (!ctrlKey && !altKey && !metaKey) return plainBindings.get(key)
  const isChapterModifier = !metaKey && ctrlKey !== mac && altKey === mac
  return isChapterModifier ? modifiedBindings.get(key) : undefined
}

export type KeyboardOptions = Readonly<{ commands: Commands; signal: AbortSignal; mac?: boolean }>

/** キー操作を、フォーカスの位置によらず受け取る(contracts/ui-operations.md の「2. キー操作」)。 */
export function watchKeyboard({ commands, signal, mac = isMac() }: KeyboardOptions): void {
  const space = new LongPress(commands)
  const options = { capture: true, signal }

  /** 部品とブラウザに渡さない。 */
  const consume = (event: KeyboardEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }

  const pressSpace = (event: KeyboardEvent) => {
    if (isButtonSelected()) return
    consume(event)
    if (!event.repeat) space.start()
  }

  const pressEscape = (event: KeyboardEvent) => {
    const fullscreen = isFullscreen()
    // 全画面でなければ、開いているメニューや一覧が受け取って閉じる。押したままの繰り返しは渡さず、
    // 1回の押下で全画面の終了と閉じる操作を重ねない(US3-13)。
    if (!fullscreen && !event.repeat) return
    consume(event)
    if (fullscreen && !event.repeat) commands.exitFullscreen()
  }

  addEventListener(
    'keydown',
    (event) => {
      if (isNativeFocus()) return
      const unmodified = !event.ctrlKey && !event.altKey && !event.metaKey
      if (event.key === ' ' && unmodified) pressSpace(event)
      else if (event.key === 'Escape' && unmodified) pressEscape(event)
      else {
        const binding = findBinding(event, mac)
        if (!binding) return
        consume(event)
        if (!event.repeat || binding.repeats) binding.run(commands)
      }
    },
    options,
  )
  addEventListener(
    'keyup',
    (event) => {
      if (event.key !== ' ') return
      const press = space.release()
      if (press === null) return
      consume(event)
      if (press === 'short') commands.togglePlay()
    },
    options,
  )
  // `blur` は伝わらないため、部品のものは届かず、ウィンドウがフォーカスを失ったときだけ届く。
  addEventListener('blur', () => space.cancel(), { signal })
  signal.addEventListener('abort', () => space.cancel())
}
