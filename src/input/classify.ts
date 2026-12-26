export type DataKind = 'info' | 'subtitle' | 'storyboard' | 'thumbnail'
export type FileKind = 'ignored' | 'media' | DataKind

/** 上から順に調べる(contracts/input-files.md の「1. 種類の判別」)。 */
const rules: readonly (readonly [readonly string[], FileKind])[] = [
  [['.live_chat.json', '.description'], 'ignored'],
  [['.info.json'], 'info'],
  [['.vtt', '.srt', '.ttml', '.srv1', '.srv2', '.srv3', '.json3'], 'subtitle'],
  [['.mhtml'], 'storyboard'],
  [['.jpg', '.jpeg', '.webp', '.png'], 'thumbnail'],
]

export function classify(fileName: string): FileKind {
  const name = fileName.toLowerCase()
  return rules.find(([suffixes]) => suffixes.some((suffix) => name.endsWith(suffix)))?.[1] ?? 'media'
}

/** 小文字にした拡張子。形式を特定できないときの表示に使う。 */
export const extensionOf = (fileName: string): string => fileName.toLowerCase().split('.').at(-1) ?? ''
