import type { SessionContext } from '@/session/context'
import { deletePosition, writePosition } from '@/storage/positions'
import { isAtEnd } from './position'

const saveIntervalMilliseconds = 5000

/**
 * 再生位置を記録し、今の位置を保存する関数を返す。準備中と、位置が末尾にあるときは、どの場合も保存しない。
 * 準備中の 0 秒で保存済みの位置を上書きすることと、次に開いたときに末尾から始まることを防ぐためである。
 */
export function trackPosition({ store, id, video, signal }: SessionContext): () => void {
  let savedAt = performance.now()

  const save = () => {
    const session = store.session(id)
    if (!session?.fileId || session.phase === 'preparing' || isAtEnd(video)) return
    savedAt = performance.now()
    void writePosition(session.fileId, video.currentTime)
  }

  video.addEventListener(
    'timeupdate',
    () => {
      if (!video.paused && performance.now() - savedAt >= saveIntervalMilliseconds) save()
    },
    { signal },
  )
  video.addEventListener('pause', save, { signal })
  video.addEventListener('seeked', save, { signal })
  video.addEventListener(
    'ended',
    () => {
      const session = store.session(id)
      // 一時停止中に末尾へ移動しただけでは、最後まで再生したことにならない。
      if (session?.fileId && session.phase === 'playing') void deletePosition(session.fileId)
    },
    { signal },
  )
  addEventListener('pagehide', save, { signal })
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'hidden') save()
    },
    { signal },
  )
  return save
}
