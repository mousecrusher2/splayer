import type { Page } from '@playwright/test'
import { channelWeights } from '../../src/loudness/channel-weights'
import { integratedLoudness } from '../unit/loudness/reference'
import { button, expect, labels, showControls } from './support'

declare global {
  interface Window {
    /** `play()` を呼んだ時点の音量と位置。 */
    playCalls: { volume: number; time: number }[]
    /** 解析 Worker に送ったメッセージの種類。 */
    workerRequests: string[]
    workerCount: number
    /** 出力の録音。チャンネルごとの区間を、時間の順に持つ。 */
    recording: { channels: number; blocks: Float32Array[][] }
    recordNext: (channels: number) => void
  }
}

/** 再生の開始、解析 Worker の使われ方、出力を記録する。ページを開く前に呼ぶ。 */
export async function observePlayback(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.playCalls = []
    window.workerRequests = []
    window.workerCount = 0
    window.recording = { channels: 0, blocks: [] }

    const NativeWorker = window.Worker
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options)
        window.workerCount += 1
      }
      override postMessage(message: { type: string }, ...rest: never[]) {
        window.workerRequests.push(message.type)
        super.postMessage(message, ...rest)
      }
    }

    let channelCount = 0
    window.recordNext = (channels) => {
      channelCount = channels
    }
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      window.playCalls.push({ volume: this.volume, time: this.currentTime })
      if (channelCount > 0) {
        const count = channelCount
        channelCount = 0
        window.recording = { channels: count, blocks: [] }
        const context = new AudioContext({ sampleRate: 48000 })
        const source = context.createMediaElementSource(this)
        // 録音に使えて、CSP のもとでも別のスクリプトを読み込まずに済むのは、この古い API だけである。
        const recorder = context.createScriptProcessor(4096, count, count)
        recorder.channelCount = count
        recorder.channelCountMode = 'explicit'
        recorder.channelInterpretation = 'discrete'
        recorder.onaudioprocess = ({ inputBuffer }) => {
          window.recording.blocks.push(
            Array.from({ length: count }, (_, index) => inputBuffer.getChannelData(index).slice()),
          )
        }
        source.connect(recorder).connect(context.destination)
        void context.resume()
      }
      return play.call(this)
    }
  })
}

/** 録音から、無音の始まりを除いたチャンネルごとの音を取り出す。`seconds` 分がたまるまで待つ。 */
export async function recordedChannels(page: Page, seconds: number): Promise<Float32Array[]> {
  // 音の出始めを待ってから数える。
  const skipped = 0.3
  await page.waitForFunction(
    (samples) => {
      const { blocks } = window.recording
      const first = blocks.findIndex((block) => block.some((channel) => channel.some((value) => value !== 0)))
      return first >= 0 && (blocks.length - first) * 4096 >= samples
    },
    (seconds + skipped) * 48000,
    { timeout: 30_000 },
  )
  const encoded = await page.evaluate(() => {
    const { channels, blocks } = window.recording
    return Array.from({ length: channels }, (_, index) => {
      const joined = new Float32Array(blocks.length * 4096)
      for (const [position, block] of blocks.entries()) joined.set(block[index] ?? [], position * 4096)
      const bytes = new Uint8Array(joined.buffer)
      let text = ''
      for (let i = 0; i < bytes.length; i += 32768)
        text += String.fromCharCode(...bytes.subarray(i, i + 32768))
      return btoa(text)
    })
  })
  const channels = encoded.map((text) => {
    const bytes = Buffer.from(text, 'base64')
    return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  })
  const start = Math.min(
    ...channels.map((channel) => channel.findIndex((value) => value !== 0)).filter((i) => i >= 0),
  )
  const from = start + Math.round(skipped * 48000)
  return channels.map((channel) => channel.slice(from, from + Math.round(seconds * 48000)))
}

/** 出力の統合ラウドネスを、検証用の実装で測る。素材は、大きさの変わらない音に限る。 */
export async function outputLoudness(page: Page, seconds = 3): Promise<number> {
  const channels = await recordedChannels(page, seconds)
  const weights = channelWeights(channels.length)
  if (!weights) throw new Error(`${channels.length} チャンネルの重みがありません`)
  return integratedLoudness(channels, 48000, weights) ?? Number.NEGATIVE_INFINITY
}

/** `frequency` の成分の大きさ(振幅)。 */
export function amplitudeAt(samples: Float32Array, frequency: number, sampleRate = 48000): number {
  let real = 0
  let imaginary = 0
  for (const [index, value] of samples.entries()) {
    const angle = (2 * Math.PI * frequency * index) / sampleRate
    real += value * Math.cos(angle)
    imaginary += value * Math.sin(angle)
  }
  return (2 * Math.hypot(real, imaginary)) / samples.length
}

export const workerRequests = (page: Page): Promise<string[]> => page.evaluate(() => window.workerRequests)
export const playCalls = (page: Page): Promise<{ volume: number; time: number }[]> =>
  page.evaluate(() => window.playCalls)

/** 設定画面を開いて、解析の設定を変え、閉じる。 */
export async function setAnalysis(page: Page, enabled: boolean): Promise<void> {
  await showControls(page)
  await button(page, labels.settings).click()
  await page.getByRole('checkbox', { name: labels.analyzeLoudness }).setChecked(enabled)
  await button(page, labels.settings).click()
  await expect(page.getByRole('checkbox', { name: labels.analyzeLoudness })).toBeHidden()
}

/** 測定値から、補正の倍率を求める。 */
export const gainFor = (lufs: number): number => 10 ** (Math.min(0, -24 - lufs) / 20)
