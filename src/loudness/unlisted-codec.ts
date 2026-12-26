import type { InputAudioTrack } from 'mediabunny'

/** WAVE の形式番号(`wFormatTag`)のうち、`A_MS/ACM` で鳴るブラウザがあるもの(research.md の R5)。 */
const acmCodecs: Readonly<Record<number, string>> = { 6: 'alaw', 7: 'ulaw' }

type Element = Readonly<{ id: number; start: number; end: number }>

/** `from` から `to` までに並ぶ EBML の要素。中身は読まずに飛ばす。 */
async function* elements(file: Blob, from: number, to: number): AsyncGenerator<Element> {
  for (let position = from; position < to; ) {
    // 識別子は4バイトまで、大きさは8バイトまでで表す。
    const header = new Uint8Array(await file.slice(position, Math.min(position + 12, to)).arrayBuffer())
    // 先頭のバイトの上位に並ぶ0の数で、全体の長さが決まる。
    const lengthAt = (index: number) => Math.clz32(header[index] ?? 0) - 23
    const idLength = lengthAt(0)
    const sizeLength = lengthAt(idLength)
    const contentAt = idLength + sizeLength
    if (idLength > 4 || sizeLength > 8 || contentAt > header.length) return
    const id = header.subarray(0, idLength).reduce((value, byte) => value * 256 + byte, 0)
    const [first = 0, ...rest] = header.subarray(idLength, contentAt)
    const mask = 0xff >> sizeLength
    // すべてのビットが1なら大きさは不明で、親の終わりまで続くものとみなす。
    const isUnknown = (first & mask) === mask && rest.every((byte) => byte === 0xff)
    const size = rest.reduce((value, byte) => value * 256 + byte, first & mask)
    const start = position + contentAt
    const end = isUnknown ? to : Math.min(start + size, to)
    yield { id, start, end }
    position = end
  }
}

async function findElement(file: Blob, parent: Omit<Element, 'id'>, id: number): Promise<Element | null> {
  for await (const element of elements(file, parent.start, parent.end)) {
    if (element.id === id) return element
  }
  return null
}

const readBytes = async (file: Blob, { start, end }: Element) =>
  new Uint8Array(await file.slice(start, end).arrayBuffer())

/**
 * Matroska の `A_MS/ACM` のトラックが、`CodecPrivate`(`WAVEFORMATEX`)の先頭に持つ形式番号。`trackNumber` は
 * `TrackNumber` の値。分からなければ `null`。
 */
export async function acmFormatTag(file: Blob, trackNumber: number): Promise<number | null> {
  const segment = await findElement(file, { start: 0, end: file.size }, 0x18538067)
  const tracks = segment && (await findElement(file, segment, 0x1654ae6b))
  if (!tracks) return null
  for await (const entry of elements(file, tracks.start, tracks.end)) {
    const number = await findElement(file, entry, 0xd7)
    if (!number) continue
    const value = (await readBytes(file, number)).reduce((sum, byte) => sum * 256 + byte, 0)
    if (value !== trackNumber) continue
    const privateData = await findElement(file, entry, 0x63a2)
    const [low, high] = privateData ? await readBytes(file, privateData) : []
    return low === undefined || high === undefined ? null : low | (high << 8)
  }
  return null
}

/** Mediabunny が形式を答えない音声の形式。鳴るブラウザがあるものだけを調べ、ほかは `null` とする(research.md の R5)。 */
export async function unlistedCodec(file: Blob, track: InputAudioTrack): Promise<string | null> {
  switch (await track.getInternalCodecId()) {
    case 'A_MS/ACM':
      return acmCodecs[(await acmFormatTag(file, track.id)) ?? 0] ?? null
    // MOV の `ms` の後に、Vorbis の形式番号(0x566F)が続く。
    case 'msVo':
      return 'vorbis'
    default:
      return null
  }
}
