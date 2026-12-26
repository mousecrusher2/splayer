import type { Storyboard, StoryboardSheet } from '@/session/types'
import type { Reader } from './readers'
import type { Arrange } from './video-data'

/** ストーリーボードを読み取る(contracts/input-files.md の5)。 */
export const readStoryboard: Reader = async () => {
  throw new Error('未実装')
}

/** 列数、行数、1場面の長さを決める。 */
export const arrangeStoryboard: Arrange = () => {
  throw new Error('未実装')
}

/** 時刻に対応する画像と、その中の場面の位置。表示できる場面がなければ `null`。 */
export function storyboardFrameAt(
  _storyboard: Storyboard,
  _seconds: number,
): { sheet: StoryboardSheet; column: number; row: number } | null {
  throw new Error('未実装')
}
