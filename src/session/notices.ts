import { messages } from '@/components/messages'
import type { Store } from './store'
import type { NoticeKind } from './types'

/** 利用者に伝えること。文は `messages.ts` で作る。 */
export type NoticeInput =
  | Readonly<{ kind: 'unsupported-codec'; codec: string }>
  | Readonly<{ kind: 'unsupported-sample-rate'; codec: string; sampleRate: number }>
  | Readonly<{ kind: 'unsupported-channels'; codec: string; channels: number }>
  | Readonly<{ kind: 'unplayable-audio'; codec: string }>
  | Readonly<{ kind: 'unplayable-media' | 'playback-failed' | 'unreadable-data'; fileName: string }>
  | Readonly<{ kind: 'unavailable-webcodecs' | 'analysis-failed' | 'multiple-media' | 'no-media' }>

function describe(input: NoticeInput): { message: string; detail: string | null } {
  switch (input.kind) {
    case 'unsupported-codec':
      return { message: messages.unsupportedCodec(input.codec), detail: input.codec }
    case 'unsupported-sample-rate':
      return { message: messages.unsupportedSampleRate(input.codec, input.sampleRate), detail: input.codec }
    case 'unsupported-channels':
      return { message: messages.unsupportedChannels(input.codec, input.channels), detail: input.codec }
    case 'unplayable-audio':
      return { message: messages.unplayableAudio(input.codec), detail: input.codec }
    case 'unplayable-media':
      return { message: messages.unplayableMedia(input.fileName), detail: input.fileName }
    case 'playback-failed':
      return { message: messages.playbackFailed(input.fileName), detail: input.fileName }
    case 'unreadable-data':
      return { message: messages.unreadableData(input.fileName), detail: input.fileName }
    case 'unavailable-webcodecs':
      return { message: messages.unavailableWebCodecs, detail: null }
    case 'analysis-failed':
      return { message: messages.analysisFailed, detail: null }
    case 'multiple-media':
      return { message: messages.multipleMedia, detail: null }
    case 'no-media':
      return { message: messages.noMedia, detail: null }
  }
}

export function notify(store: Store, input: NoticeInput): void {
  const kind: NoticeKind = input.kind
  store.addNotice({ kind, ...describe(input) })
}
