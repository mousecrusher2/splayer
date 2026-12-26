/**
 * BS.1770 のチャンネルの重み。`AudioData` からはチャンネル数しか分からないため、並びは
 * contracts/loudness-worker.md の「チャンネルの重み」のとおりとみなす。
 */
const weights: Readonly<Record<number, readonly number[]>> = {
  1: [1],
  2: [1, 1],
  5: [1, 1, 1, 1.41, 1.41],
  6: [1, 1, 1, 0, 1.41, 1.41],
}

/** 表にないチャンネル数では `null` を返す。 */
export const channelWeights = (channels: number): readonly number[] | null => weights[channels] ?? null
