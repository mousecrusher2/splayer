import type * as Bindings from '../../crates/loudness/pkg/loudness'
// @ts-expect-error wasm-pack は、このファイルの型を出力しない
import * as untypedBindings from '../../crates/loudness/pkg/loudness_bg.js'
import type * as Exports from '../../crates/loudness/pkg/loudness_bg.wasm'
import dataUrl from '../../crates/loudness/pkg/loudness_bg.wasm?url&inline'

// oxlint-disable-next-line typescript/no-unsafe-assignment -- 型は loudness.d.ts と同じである。
const bindings: typeof Bindings & { __wbg_set_wasm: (exports: typeof Exports) => void } = untypedBindings

/** 埋め込んだ WASM を組み立てる。CSP で通信を禁止しているため、`fetch` は使えない(R12)。 */
function instantiate(): typeof Exports {
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0))
  const { exports } = new WebAssembly.Instance(new WebAssembly.Module(bytes), {
    // oxlint-disable-next-line typescript/no-unsafe-assignment -- WASM が呼び出すだけで、型は使わない。
    './loudness_bg.js': untypedBindings,
  })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 埋め込んだ WASM の型は決まっている。
  return exports as typeof Exports
}

// wasm-pack が出力する loudness.js と同じ手順。loudness.js は WASM を別のファイルから読むため使わない
const wasm = instantiate()
bindings.__wbg_set_wasm(wasm)
wasm.__wbindgen_start()

/** 係数の表にある周波数か。 */
export function supportsSampleRate(sampleRate: number): boolean {
  return bindings.supportsSampleRate(sampleRate)
}

/** ITU-R BS.1770 の統合ラウドネスを計算する。使い終わったら `free()` を呼ぶ。 */
export class LoudnessMeter {
  readonly #meter: Bindings.LoudnessMeter

  /** weights の長さがチャンネル数。表にない周波数では例外を投げる。 */
  constructor(sampleRate: number, weights: readonly number[]) {
    const meter = bindings.LoudnessMeter.create(sampleRate, Float64Array.from(weights))
    if (!meter) throw new RangeError(`${sampleRate} Hz の係数はありません`)
    this.#meter = meter
  }

  /**
   * 1チャンネル分のサンプルを直接書き込む場所。WASM のメモリが拡張されると古い参照は無効になるため、
   * かたまりごとに呼び直す。同じ frames で全チャンネルを続けて呼ぶ間は、先に返した参照も有効である。
   */
  channel(index: number, frames: number): Float32Array<ArrayBuffer> {
    const offset = this.#meter.channel(index, frames)
    return new Float32Array(wasm.memory.buffer, offset, frames)
  }

  /** channel() に書き込んだ frames サンプルを計算に加える。 */
  process(frames: number): void {
    this.#meter.process(frames)
  }

  /** 統合ラウドネス。定まらなければ null。 */
  integrated(): number | null {
    return this.#meter.integrated() ?? null
  }

  free(): void {
    this.#meter.free()
  }
}
