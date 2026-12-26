import { Progress, ProgressLabel } from '@/components/ui/progress'
import { usePlayer } from '@/session/store'
import { messages } from './messages'

/** 解析の進み具合。解析を始めてから終わるまでの間だけ示す(FR-015)。 */
export function AnalysisProgress() {
  const progress = usePlayer(({ session }) =>
    session?.loudness.kind === 'analyzing' ? session.loudness.progress : null,
  )
  if (progress === null) return null
  return (
    <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
      <Progress
        data-testid="analysis-progress"
        value={Math.floor(progress * 100)}
        className="w-80 max-w-[80%] justify-center rounded-lg bg-black/70 px-5 py-4"
      >
        <ProgressLabel className="tabular-nums">{messages.analyzing(progress)}</ProgressLabel>
      </Progress>
    </div>
  )
}
