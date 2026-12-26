import type { Done, Failed, Inspected } from './protocol'

/** ファイル1つを扱う解析 Worker。 */
export type LoudnessClient = Readonly<{
  inspect: (file: File, video: HTMLVideoElement) => Promise<Inspected | Failed>
  /** 直前の `inspect` で決まった音声を解析する。 */
  analyze: (onProgress: (ratio: number) => void) => Promise<Done | Failed>
  /** 終了した後は、待っている結果も返らない。 */
  terminate: () => void
}>
