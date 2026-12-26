import type { HeatmapSegment } from '@/session/types'

/** heatmap のグラフ。横位置は、シークバーと同じ「時刻 ÷ 全体の長さ」とする。 */
export function Heatmap({ segments, duration }: { segments: readonly HeatmapSegment[]; duration: number }) {
  const visible = segments.filter(({ start }) => start < duration)
  if (visible.length === 0) return null
  // 横を秒、縦を値の座標とし、親要素の大きさに引き伸ばす。
  const path = visible
    .map(({ start, end, value }) => `M${start} 1V${1 - value}H${Math.min(end, duration)}V1Z`)
    .join('')
  return (
    <svg
      data-testid="heatmap"
      aria-hidden="true"
      viewBox={`0 0 ${duration} 1`}
      preserveAspectRatio="none"
      className="pointer-events-none size-full"
    >
      <path d={path} className="fill-white/40" />
    </svg>
  )
}
