import { validateSelection } from '@/input/validate-selection'
import { type DataFile, loadData } from '@/metadata/load-data'
import { emptyVideoData } from '@/metadata/video-data'
import { connectCaptions } from '@/playback/captions'
import { trackFrames } from '@/playback/frame-step'
import { trackPosition } from '@/playback/position-tracker'
import type { SessionContext } from './context'
import { loadMedia, releaseMedia } from './load-media'
import { connectMediaEvents } from './media-events'
import { notify } from './notices'
import { type PrepareOptions, prepare } from './prepare'
import type { Store } from './store'
import type { Session } from './types'

type Current = Readonly<{ context: SessionContext; lifetime: AbortController; savePosition: () => void }>

/** ファイルを開く手順。セッションと候補の始まりと終わりは、ここだけで扱う。 */
export class Opener {
  readonly #store: Store
  readonly #options: PrepareOptions
  #current: Current | null = null

  constructor(store: Store, options: PrepareOptions) {
    this.#store = store
    this.#options = options
  }

  readonly current = (): SessionContext | null => this.#current?.context ?? null

  readonly open = (files: readonly File[]): void => {
    const { candidate, session } = this.#store.get()
    const selection = validateSelection(files, { candidate: candidate !== null, session: session !== null })
    switch (selection.kind) {
      case 'switch':
        void this.#openMedia(selection.media, selection.data)
        break
      case 'add': {
        const target = selection.target === 'candidate' ? candidate : session
        if (target) loadData(this.#store, target.id, selection.data)
        break
      }
      case 'reject':
        notify(this.#store, { kind: selection.reason })
        break
      case 'ignore':
        break
    }
  }

  async #openMedia(file: File, data: readonly DataFile[]): Promise<void> {
    const store = this.#store
    this.#discardCandidate()
    const { video, playable } = loadMedia(file)
    const id = store.nextId()
    store.setCandidate({ id, file, video, data: emptyVideoData, pendingData: 0, nextInputOrder: 0 })
    loadData(store, id, data)

    const accepted = await playable
    // 確かめている間に別のメディアが指定されたら、この候補はすでに捨てられている。
    if (store.get().candidate?.id !== id) return
    if (!accepted) {
      this.#discardCandidate()
      notify(store, { kind: 'unplayable-media', fileName: file.name })
      return
    }
    this.#current?.savePosition()
    this.#endCurrent()
    this.#begin(store.acceptCandidate())
  }

  #discardCandidate(): void {
    const { candidate } = this.#store.get()
    if (!candidate) return
    this.#store.setCandidate(null)
    releaseMedia(candidate.video)
  }

  #begin({ id, file, video }: Session): void {
    const lifetime = new AbortController()
    const context: SessionContext = {
      store: this.#store,
      id,
      video,
      signal: lifetime.signal,
      hold: null,
      mediaTime: null,
      fail: () => {
        if (lifetime.signal.aborted) return
        this.#endCurrent()
        this.#store.closeSession()
        notify(this.#store, { kind: 'playback-failed', fileName: file.name })
      },
    }
    // 位置の記録は、状態が変わる前の `phase` を見るため、先に登録する。
    const savePosition = trackPosition(context)
    connectMediaEvents(context)
    trackFrames(context)
    connectCaptions(context)
    this.#current = { context, lifetime, savePosition }
    void prepare(context, file, this.#options)
  }

  #endCurrent(): void {
    if (!this.#current) return
    const { context, lifetime } = this.#current
    this.#current = null
    lifetime.abort()
    releaseMedia(context.video)
  }
}
