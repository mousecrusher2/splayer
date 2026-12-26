/** ファイル名を `名前.言語.拡張子` とみなして、言語を得る。 */
export function languageFromFileName(_fileName: string): string | null {
  throw new Error('未実装')
}

/** 言語の部分から、採用できるところまでの BCP 47 タグを作る。 */
export function parseLanguageTag(_text: string): string | null {
  throw new Error('未実装')
}

export function primaryLanguage(_lang: string): string {
  throw new Error('未実装')
}
