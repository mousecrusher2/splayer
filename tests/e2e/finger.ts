import type { CDPSession, Page } from '@playwright/test'

export type Point = Readonly<{ x: number; y: number }>
export type Finger = Readonly<{
  down: (point: Point) => Promise<void>
  up: () => Promise<void>
  cancel: () => Promise<void>
  tap: (point: Point) => Promise<void>
}>

/**
 * 1本の指。Chrome と Edge では CDP で本物のタッチを送り、Playwright がタッチに対応しない Firefox では、
 * PointerEvent を合成する。
 */
export async function createFinger(page: Page, browserName: string): Promise<Finger> {
  let last: Point = { x: 0, y: 0 }
  let session: CDPSession | null = null
  if (browserName === 'chromium') session = await page.context().newCDPSession(page)
  const send = async (kind: 'Start' | 'End' | 'Cancel') => {
    if (session) {
      await session.send('Input.dispatchTouchEvent', {
        type: `touch${kind}`,
        touchPoints: kind === 'Start' ? [last] : [],
      })
      return
    }
    await page.evaluate(
      ([type, { x, y }]) => {
        const target = document.elementFromPoint(x, y)
        const init = { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: x, clientY: y }
        target?.dispatchEvent(new PointerEvent(type, { ...init, bubbles: true, cancelable: true }))
      },
      [{ Start: 'pointerdown', End: 'pointerup', Cancel: 'pointercancel' }[kind], last] as const,
    )
  }
  const down = async (point: Point) => {
    last = point
    await send('Start')
  }
  const up = () => send('End')
  return {
    down,
    up,
    cancel: () => send('Cancel'),
    tap: async (point) => {
      await down(point)
      await up()
    },
  }
}
