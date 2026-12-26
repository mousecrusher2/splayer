/** 係数の表にある周波数か。 */
export function supportsSampleRate(_sampleRate: number): boolean {
  throw new Error('未実装')
}

export class LoudnessMeter {
  /** weights の長さがチャンネル数。表にない周波数では例外を投げる。 */
  constructor(_sampleRate: number, _weights: readonly number[]) {
    throw new Error('未実装')
  }

  channel(_index: number, _frames: number): Float32Array<ArrayBuffer> {
    throw new Error('未実装')
  }

  process(_frames: number): void {
    throw new Error('未実装')
  }

  integrated(): number | null {
    throw new Error('未実装')
  }

  free(): void {
    throw new Error('未実装')
  }
}
