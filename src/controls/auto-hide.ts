const idleMilliseconds = 3000

/** 操作部を、操作がないまま3秒たつと消し、次の操作で表示する(FR-009)。 */
export class AutoHide {
  #visible = true
  #timer: ReturnType<typeof setTimeout> | undefined
  /** 開いているメニューや、ドラッグの途中など、表示し続ける理由。 */
  readonly #holds = new Set<string>()
  readonly #listeners = new Set<() => void>()

  readonly isVisible = (): boolean => this.#visible

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #update(visible: boolean): void {
    clearTimeout(this.#timer)
    if (visible && this.#holds.size === 0) {
      this.#timer = setTimeout(() => this.#update(false), idleMilliseconds)
    }
    if (visible === this.#visible) return
    this.#visible = visible
    for (const listener of [...this.#listeners]) listener()
  }

  /** 操作があったときに呼ぶ。 */
  show(): void {
    this.#update(true)
  }

  /** メニューを開いている間やドラッグ中は消さない。 */
  hide(): void {
    if (this.#holds.size === 0) this.#update(false)
  }

  toggle(): void {
    if (this.#visible) this.hide()
    else this.show()
  }

  hold(reason: string): void {
    this.#holds.add(reason)
    this.#update(true)
  }

  release(reason: string): void {
    if (this.#holds.delete(reason)) this.#update(true)
  }
}

export const autoHide = new AutoHide()

/** 映像の表示領域のタッチでは、タップで表示と非表示を切り替えるため、触れただけでは表示しない(pointer.ts)。 */
const togglesByTap = ({ pointerType, target }: PointerEvent) =>
  pointerType === 'touch' &&
  target instanceof Element &&
  target.closest('[data-tap-toggles-controls]') !== null

/** ポインターとキーの操作を見張る。 */
export function watchActivity(target: AutoHide, signal: AbortSignal): void {
  const options = { capture: true, passive: true, signal }
  let last: { x: number; y: number } | null = null
  addEventListener(
    'pointermove',
    (event) => {
      const { clientX: x, clientY: y } = event
      if (togglesByTap(event)) return
      // 画面の変化だけでも、止まっているポインターに `pointermove` が届くことがある。
      if (last?.x === x && last.y === y) return
      last = { x, y }
      target.show()
    },
    options,
  )
  for (const type of ['pointerdown', 'pointerup'] as const) {
    addEventListener(type, (event) => togglesByTap(event) || target.show(), options)
  }
  for (const type of ['keydown', 'wheel']) {
    addEventListener(type, () => target.show(), options)
  }
  target.show()
}
