import { usePlayer } from '@/session/store'
import { useHasPicture, useObjectUrl } from './hooks'

/** 映像のない間、つまり解析を待つ間と、音声ファイルを開いている間に示すサムネイル(FR-024)。 */
export function Thumbnail({ video }: { video: HTMLVideoElement }) {
  const blob = usePlayer((state) => state.session?.data.thumbnail?.blob ?? null)
  const preparing = usePlayer((state) => state.session?.phase === 'preparing')
  const hasPicture = useHasPicture(video)
  return blob && (preparing || !hasPicture) ? <Picture blob={blob} /> : null
}

function Picture({ blob }: { blob: Blob }) {
  const url = useObjectUrl(blob)
  return (
    url && (
      <img
        data-testid="thumbnail"
        src={url}
        alt=""
        draggable={false}
        className="pointer-events-none absolute inset-0 size-full bg-black object-contain"
      />
    )
  )
}
