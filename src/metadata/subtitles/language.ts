const languageNames = new Intl.DisplayNames('ja', { type: 'language', fallback: 'none' })

/** ファイル名を `名前.言語.拡張子` とみなして、言語を得る。 */
export function languageFromFileName(fileName: string): string | null {
  const parts = fileName.split('.')
  return parts.length < 3 ? null : parseLanguageTag(parts.at(-2) ?? '')
}

/**
 * 言語の部分から、採用できるところまでの BCP 47 タグを作る。翻訳元の言語、名前付きの字幕の識別子、`orig` の
 * どれも文字や地域の形にならないため、そこで打ち切られる(contracts/input-files.md の「言語」)。
 */
export function parseLanguageTag(text: string): string | null {
  const [first = '', ...rest] = text.split('-')
  const primary = first.toLowerCase()
  if (!/^[a-z]{2,3}$/.test(primary) || !languageNames.of(primary)) return null
  const tag = [primary]
  for (const pattern of [/^[A-Z][a-z]{3}$/, /^(?:[A-Z]{2}|\d{3})$/]) {
    const subtag = rest[0]
    if (subtag !== undefined && pattern.test(subtag)) {
      tag.push(subtag)
      rest.shift()
    }
  }
  return tag.join('-')
}

/** 主言語の日本語名。 */
export const languageName = (lang: string): string | undefined => languageNames.of(primaryLanguage(lang))

export function primaryLanguage(lang: string): string {
  return lang.split('-', 1)[0] ?? lang
}
