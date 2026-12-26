import type { Chapter } from '@/session/types'

/** ブラウザは位置を丸めるため、開始時刻へ移動した直後の位置は、開始時刻のわずかに手前になりうる。 */
const rounding = 0.001

/** 終わりの時刻とメディアの長さの差がこの秒数までなら、末尾まで続くチャプターとみなす(contracts/input-files.md)。 */
const endTolerance = 1

/** `seconds` を含むチャプター。`duration` はメディアの長さ。 */
export function chapterAt(chapters: readonly Chapter[], seconds: number, duration: number): Chapter | null {
  const position = seconds + rounding
  const includes = ({ start, end }: Chapter) =>
    start <= position && (position < end || end >= duration - endTolerance)
  return chapters.findLast(includes) ?? null
}

/**
 * 移動先のチャプター。次は `seconds` より後に始まる最初のもの、前は、その3秒前までに始まる最後のものとする
 * (contracts/ui-operations.md の `chapter`)。
 */
export function adjacentChapter(
  chapters: readonly Chapter[],
  seconds: number,
  direction: 1 | -1,
): Chapter | null {
  const ordered = chapters.toSorted((a, b) => a.start - b.start)
  const next = ({ start }: Chapter) => start > seconds + rounding
  const previous = ({ start }: Chapter) => start <= seconds - 3 + rounding
  return (direction === 1 ? ordered.find(next) : ordered.findLast(previous)) ?? null
}
