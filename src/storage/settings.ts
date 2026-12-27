export type Settings = Readonly<{
  version: 1
  volume: number
  muted: boolean
  rate: number
  captionsOn: boolean
  captionLang: string | null
  analyzeLoudness: boolean
  doubleTapSeconds: number
}>

const storageKey = 'splayer.settings'

export const defaultSettings: Settings = {
  version: 1,
  volume: 1,
  muted: false,
  rate: 1,
  captionsOn: false,
  captionLang: null,
  analyzeLoudness: true,
  doubleTapSeconds: 10,
}

function isLanguageTag(value: string): boolean {
  try {
    return Intl.getCanonicalLocales(value).length === 1
  } catch {
    return false
  }
}

const readBoolean = (value: unknown) => (typeof value === 'boolean' ? value : undefined)

const readNumber = (isValid: (value: number) => boolean) => (value: unknown) =>
  typeof value === 'number' && isValid(value) ? value : undefined

/** 保存されていた値を、項目の型として読む。不正なら `undefined`。 */
const readers: { [K in Exclude<keyof Settings, 'version'>]: (value: unknown) => Settings[K] | undefined } = {
  volume: readNumber((value) => value >= 0 && value <= 1),
  muted: readBoolean,
  rate: readNumber((value) => value >= 0.25 && value <= 2 && Number.isInteger(value * 4)),
  captionsOn: readBoolean,
  captionLang: (value) =>
    value === null || (typeof value === 'string' && isLanguageTag(value)) ? value : undefined,
  analyzeLoudness: readBoolean,
  doubleTapSeconds: readNumber((value) => Number.isSafeInteger(value) && value >= 1),
}

/** 不正な項目だけを初期値に戻す。版が違うときは、すべて初期値にする。 */
export function parseSettings(json: string | null): Settings {
  if (json === null) return defaultSettings
  let stored: unknown
  try {
    stored = JSON.parse(json)
  } catch {
    return defaultSettings
  }
  if (typeof stored !== 'object' || stored === null) return defaultSettings
  const values: Partial<Record<keyof Settings, unknown>> = stored
  if (values.version !== defaultSettings.version) return defaultSettings
  const read = <K extends keyof typeof readers>(key: K): Settings[K] => {
    const value = readers[key](values[key])
    // `null` は正しい値でもあるので、`??` で初期値に置き換えない。
    if (value === undefined) return defaultSettings[key]
    return value
  }
  return {
    version: defaultSettings.version,
    volume: read('volume'),
    muted: read('muted'),
    rate: read('rate'),
    captionsOn: read('captionsOn'),
    captionLang: read('captionLang'),
    analyzeLoudness: read('analyzeLoudness'),
    doubleTapSeconds: read('doubleTapSeconds'),
  }
}

/** 保存を禁じたブラウザでは、`localStorage` を参照するだけで例外になる。 */
function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

export function loadSettings(storage: Storage | null = browserStorage()): Settings {
  try {
    return parseSettings(storage?.getItem(storageKey) ?? null)
  } catch {
    return defaultSettings
  }
}

export function saveSettings(settings: Settings, storage: Storage | null = browserStorage()): void {
  try {
    storage?.setItem(storageKey, JSON.stringify(settings))
  } catch {
    // 保存できなくても、その場の値で動かす(FR-035)。
  }
}
