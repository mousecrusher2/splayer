/**
 * BS.1770 のチャンネルの重み。`AudioData` からはチャンネル数しか分からないため、5チャンネルは
 * L、R、C、Ls、Rs、6チャンネルは L、R、C、LFE、Ls、Rs の並びとみなす。ほかのチャンネル数は
 * 解析しない(FR-010)。
 */
const weights: Readonly<Record<number, readonly number[]>> = {
  1: [1],
  2: [1, 1],
  5: [1, 1, 1, 1.41, 1.41],
  6: [1, 1, 1, 0, 1.41, 1.41],
}

/** 表にないチャンネル数では `null` を返す。 */
export const channelWeights = (channels: number): readonly number[] | null => weights[channels] ?? null
