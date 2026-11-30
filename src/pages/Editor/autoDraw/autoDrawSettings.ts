export interface AutoDrawSettings {
  speed: number
  variation: number
  curves: number
  loops: number
  pressure: number
  tilt: number
  twist: number
  straights: number
  traceBelow: boolean
}

export const DEFAULT_AUTODRAW_SETTINGS: AutoDrawSettings = {
  speed: 0.5,
  variation: 1,
  curves: 0.5,
  loops: 0.12,
  pressure: 0.35,
  tilt: 0.45,
  twist: 0.5,
  straights: 0.12,
  traceBelow: false,
}

const STORAGE_KEY = 'drawith-auto-draw'

const clamp01 = (value: number, fallback: number) =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback

export const normalizeAutoDrawSettings = (
  value?: Partial<AutoDrawSettings> | null
): AutoDrawSettings => {
  const read = (key: Exclude<keyof AutoDrawSettings, 'traceBelow'>) =>
    clamp01(value?.[key] ?? DEFAULT_AUTODRAW_SETTINGS[key], DEFAULT_AUTODRAW_SETTINGS[key])
  return {
    speed: read('speed'),
    variation: read('variation'),
    curves: read('curves'),
    loops: read('loops'),
    pressure: read('pressure'),
    tilt: read('tilt'),
    twist: read('twist'),
    straights: read('straights'),
    traceBelow: value?.traceBelow === true,
  }
}

const readStored = (): AutoDrawSettings => {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_AUTODRAW_SETTINGS }
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_AUTODRAW_SETTINGS }
    return normalizeAutoDrawSettings(JSON.parse(raw) as Partial<AutoDrawSettings>)
  } catch {
    return { ...DEFAULT_AUTODRAW_SETTINGS }
  }
}

let current: AutoDrawSettings | null = null

const load = (): AutoDrawSettings => {
  if (current) return current
  current = readStored()
  return current
}

export const getAutoDrawSettings = (): AutoDrawSettings => load()

export type AutoDrawSliderKey = Exclude<keyof AutoDrawSettings, 'traceBelow'>

export const setAutoDrawTraceBelow = (enabled: boolean) => {
  current = normalizeAutoDrawSettings({ ...load(), traceBelow: enabled })
  try {
    localStorage?.setItem(STORAGE_KEY, JSON.stringify(current))
  } catch {
    // Ignore private-mode storage failures.
  }
}

export const updateAutoDrawSetting = (key: AutoDrawSliderKey, value: number) => {
  current = normalizeAutoDrawSettings({ ...load(), [key]: value })
  try {
    localStorage?.setItem(STORAGE_KEY, JSON.stringify(current))
  } catch {
    // Ignore private-mode storage failures.
  }
}
