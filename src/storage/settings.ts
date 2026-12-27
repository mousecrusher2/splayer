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

const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean'

function isLanguageTag(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    return Intl.getCanonicalLocales(value).length === 1
  } catch {
    return false
  }
}

const isValid: { [K in keyof Settings]: (value: unknown) => boolean } = {
  version: (value) => value === 1,
  volume: (value) => typeof value === 'number' && value >= 0 && value <= 1,
  muted: isBoolean,
  rate: (value) => typeof value === 'number' && value >= 0.25 && value <= 2 && Number.isInteger(value * 4),
  captionsOn: isBoolean,
  captionLang: (value) => value === null || isLanguageTag(value),
  analyzeLoudness: isBoolean,
  doubleTapSeconds: (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1,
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
  if (!isValid.version(values.version)) return defaultSettings
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Object.keys` は、キーを `string` として返す。
  const keys = Object.keys(defaultSettings) as (keyof Settings)[]
  const valid = keys.filter((key) => isValid[key](values[key]))
  return { ...defaultSettings, ...Object.fromEntries(valid.map((key) => [key, values[key]])) }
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
