import { emptyVideoData } from '@/metadata/video-data'
import { Store } from '@/session/store'
import type { Candidate } from '@/session/types'
import { defaultSettings, type Settings } from '@/storage/settings'

export const createStore = (settings: Partial<Settings> = {}) =>
  new Store({ ...defaultSettings, ...settings })

/** 受け入れる前の候補を作り、その `id` を返す。 */
export function addCandidate(store: Store, name = 'video.mp4', video = {} as HTMLVideoElement): number {
  const candidate: Candidate = {
    id: store.nextId(),
    file: new File(['media'], name),
    video,
    data: emptyVideoData,
    pendingData: 0,
    nextInputOrder: 0,
  }
  store.setCandidate(candidate)
  return candidate.id
}

/** 待っている処理を、保留中のものがなくなるまで進める。 */
export const settle = () => new Promise<void>((resolve) => setTimeout(resolve))
