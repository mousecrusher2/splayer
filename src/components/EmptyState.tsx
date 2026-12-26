import { FilePicker } from './FilePicker'
import { labels } from './messages'

/** ファイルを開いていない画面。 */
export function EmptyState() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 p-8 text-center">
      <p className="text-lg text-muted-foreground">{labels.empty}</p>
      <FilePicker />
    </div>
  )
}
