import type { LoudnessState } from '@/session/types'

/** 補正の目標(FR-011)。 */
const targetLufs = -24

/** 補正の倍率。目標より小さい音は、大きくせずに元のまま再生する。 */
export function correctionGain(loudness: LoudnessState): number {
  return loudness.kind === 'measured' ? 10 ** (Math.min(0, targetLufs - loudness.lufs) / 20) : 1
}

let audioContext: AudioContext | null = null
const gainNodes = new WeakMap<HTMLVideoElement, GainNode>()

/** `volume` を変えられない環境で、代わりに出力の大きさを変える(research.md の R4)。 */
export function setOutputGain(video: HTMLVideoElement, gain: number): void {
  let node = gainNodes.get(video)
  if (!node) {
    // 元の大きさでよい間は、要素だけで再生する。
    if (gain === 1) return
    audioContext ??= new AudioContext()
    node = audioContext.createGain()
    audioContext.createMediaElementSource(video).connect(node).connect(audioContext.destination)
    gainNodes.set(video, node)
  }
  node.gain.value = gain
  resumeOutput()
}

/** 利用者の操作の中で呼ぶと、ブラウザに止められていた出力が動き出す。 */
export function resumeOutput(): void {
  if (audioContext?.state === 'suspended') void audioContext.resume()
}
