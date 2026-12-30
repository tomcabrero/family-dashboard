export const WEATHER_REFRESH_INTERVAL_MS = 30 * 60 * 1000
export const BROOMFIELD_LAT = 39.9205
export const BROOMFIELD_LON = -105.0867
export const WEATHER_LOCATION_LABEL = 'Broomfield'

const WEATHER_CACHE_STORAGE_KEY = 'family_dashboard_weather_cache_v1'
const FETCH_TIMEOUT_MS = 15_000
const WEATHER_API_URL = `https://api.open-meteo.com/v1/forecast?latitude=${BROOMFIELD_LAT}&longitude=${BROOMFIELD_LON}&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=celsius&timezone=America%2FDenver&forecast_days=16`

export type WeatherIconKind =
  'clear' | 'partly-cloudy' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'thunder'

export interface CurrentWeather {
  tempC: number
  weatherCode: number
  conditionLabel: string
  iconKind: WeatherIconKind
  isDay: boolean
}

export interface DailyForecast {
  dateKey: string
  highC: number
  lowC: number
  weatherCode: number
  conditionLabel: string
  iconKind: WeatherIconKind
  precipProbMax: number
}

export interface WeatherData {
  fetchedAt: string
  locationLabel: string
  current: CurrentWeather
  dailyByDate: Record<string, DailyForecast>
}

const VALID_ICON_KINDS = new Set<WeatherIconKind>([
  'clear',
  'partly-cloudy',
  'cloudy',
  'fog',
  'drizzle',
  'rain',
  'snow',
  'thunder',
])

export function mapWmoWeatherCode(code: number): { label: string; iconKind: WeatherIconKind } {
  if (code === 0) return { label: 'Clear', iconKind: 'clear' }
  if (code === 1 || code === 2) return { label: 'Partly Cloudy', iconKind: 'partly-cloudy' }
  if (code === 3) return { label: 'Overcast', iconKind: 'cloudy' }
  if (code === 45 || code === 48) return { label: 'Fog', iconKind: 'fog' }
  if (code >= 51 && code <= 57) return { label: 'Drizzle', iconKind: 'drizzle' }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: 'Rain', iconKind: 'rain' }
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { label: 'Snow', iconKind: 'snow' }
  }
  if (code >= 95 && code <= 99) return { label: 'Storm', iconKind: 'thunder' }
  return { label: 'Cloudy', iconKind: 'cloudy' }
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export function renderWeatherIconSvg(
  iconKind: WeatherIconKind,
  className = 'weather-svg-icon',
): string {
  const safeClass = escapeAttr(className)
  const open = `<svg class="${safeClass}" viewBox="0 0 24 24" aria-hidden="true">`
  const close = '</svg>'

  switch (iconKind) {
    case 'clear':
      return (
        open +
        '<circle cx="12" cy="12" r="4.5" fill="#FBBF24" stroke="#F59E0B" stroke-width="1.4"/>' +
        '<g stroke="#F59E0B" stroke-width="1.8" stroke-linecap="round">' +
        '<line x1="12" y1="2.5" x2="12" y2="5"/>' +
        '<line x1="12" y1="19" x2="12" y2="21.5"/>' +
        '<line x1="2.5" y1="12" x2="5" y2="12"/>' +
        '<line x1="19" y1="12" x2="21.5" y2="12"/>' +
        '<line x1="5.3" y1="5.3" x2="7.1" y2="7.1"/>' +
        '<line x1="16.9" y1="16.9" x2="18.7" y2="18.7"/>' +
        '<line x1="18.7" y1="5.3" x2="16.9" y2="7.1"/>' +
        '<line x1="7.1" y1="16.9" x2="5.3" y2="18.7"/>' +
        '</g>' +
        close
      )
    case 'partly-cloudy':
      return (
        open +
        '<circle cx="9.2" cy="8.8" r="3.4" fill="#FBBF24" stroke="#F59E0B" stroke-width="1.2"/>' +
        '<g stroke="#F59E0B" stroke-width="1.5" stroke-linecap="round">' +
        '<line x1="9.2" y1="2.7" x2="9.2" y2="4.1"/>' +
        '<line x1="3.1" y1="8.8" x2="4.5" y2="8.8"/>' +
        '<line x1="4.9" y1="4.5" x2="5.9" y2="5.5"/>' +
        '<line x1="13.5" y1="4.5" x2="12.5" y2="5.5"/>' +
        '</g>' +
        '<path d="M8.5 18.5h8.2a3.3 3.3 0 0 0 .3-6.58A4.4 4.4 0 0 0 8.5 10.9a3.8 3.8 0 0 0 0 7.6Z" fill="#CBD5E1" fill-opacity="0.88" stroke="#64748B" stroke-width="1.4" stroke-linejoin="round"/>' +
        close
      )
    case 'cloudy':
      return (
        open +
        '<path d="M6.8 18h10.4a3.8 3.8 0 0 0 .4-7.58A5.2 5.2 0 0 0 7.6 9.3a4.4 4.4 0 0 0-.8 8.7Z" fill="#CBD5E1" fill-opacity="0.9" stroke="#64748B" stroke-width="1.5" stroke-linejoin="round"/>' +
        close
      )
    case 'fog':
      return (
        open +
        '<path d="M6.5 13h11a3 3 0 0 0 .25-5.99A4.2 4.2 0 0 0 9.6 6.2a3.4 3.4 0 0 0-3.1 6.8Z" fill="#CBD5E1" fill-opacity="0.82" stroke="#64748B" stroke-width="1.3" stroke-linejoin="round"/>' +
        '<g stroke="#94A3B8" stroke-width="1.8" stroke-linecap="round">' +
        '<line x1="4" y1="16" x2="20" y2="16"/>' +
        '<line x1="6" y1="19.5" x2="18" y2="19.5"/>' +
        '</g>' +
        close
      )
    case 'drizzle':
      return (
        open +
        '<path d="M6.8 14.2h10.2a3.2 3.2 0 0 0 .35-6.38A4.6 4.6 0 0 0 8.5 7.1a3.7 3.7 0 0 0-1.7 7.1Z" fill="#CBD5E1" fill-opacity="0.9" stroke="#64748B" stroke-width="1.4" stroke-linejoin="round"/>' +
        '<g stroke="#38BDF8" stroke-width="1.7" stroke-linecap="round">' +
        '<line x1="8.5" y1="17" x2="7.7" y2="19.1"/>' +
        '<line x1="12.5" y1="17.6" x2="11.7" y2="19.7"/>' +
        '<line x1="16.2" y1="17" x2="15.4" y2="19.1"/>' +
        '</g>' +
        close
      )
    case 'rain':
      return (
        open +
        '<path d="M6.8 13.8h10.2a3.2 3.2 0 0 0 .35-6.38A4.6 4.6 0 0 0 8.5 6.7a3.7 3.7 0 0 0-1.7 7.1Z" fill="#94A3B8" fill-opacity="0.88" stroke="#475569" stroke-width="1.4" stroke-linejoin="round"/>' +
        '<g stroke="#0EA5E9" stroke-width="1.9" stroke-linecap="round">' +
        '<line x1="8.2" y1="16.4" x2="6.8" y2="20.4"/>' +
        '<line x1="12.5" y1="16.8" x2="11.1" y2="20.8"/>' +
        '<line x1="16.6" y1="16.4" x2="15.2" y2="20.4"/>' +
        '</g>' +
        close
      )
    case 'snow':
      return (
        open +
        '<path d="M6.8 13.8h10.2a3.2 3.2 0 0 0 .35-6.38A4.6 4.6 0 0 0 8.5 6.7a3.7 3.7 0 0 0-1.7 7.1Z" fill="#E2E8F0" fill-opacity="0.92" stroke="#64748B" stroke-width="1.4" stroke-linejoin="round"/>' +
        '<g fill="#38BDF8">' +
        '<circle cx="8" cy="17.4" r="1.25"/>' +
        '<circle cx="12.2" cy="19.8" r="1.25"/>' +
        '<circle cx="16.2" cy="17.4" r="1.25"/>' +
        '<circle cx="10" cy="20.6" r="0.9"/>' +
        '<circle cx="14.5" cy="20.6" r="0.9"/>' +
        '</g>' +
        close
      )
    case 'thunder':
      return (
        open +
        '<path d="M6.8 13.6h10.2a3.2 3.2 0 0 0 .35-6.38A4.6 4.6 0 0 0 8.5 6.5a3.7 3.7 0 0 0-1.7 7.1Z" fill="#64748B" fill-opacity="0.92" stroke="#475569" stroke-width="1.4" stroke-linejoin="round"/>' +
        '<path d="M12.6 13.4 9.5 18.2h2.7l-1.1 3.6 4.4-5.4h-2.8l1.2-3Z" fill="#FBBF24" stroke="#D97706" stroke-width="1" stroke-linejoin="round"/>' +
        close
      )
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function clampPrecipProbability(value: unknown): number {
  if (!isFiniteNumber(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function normalizeOpenMeteoPayload(
  payload: unknown,
  locationLabel = WEATHER_LOCATION_LABEL,
): WeatherData {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Unexpected response format from weather endpoint')
  }

  const root = payload as Record<string, unknown>
  const rawCurrent = root.current
  const rawDaily = root.daily

  if (!rawCurrent || typeof rawCurrent !== 'object') {
    throw new Error('Weather payload is missing current conditions')
  }
  if (!rawDaily || typeof rawDaily !== 'object') {
    throw new Error('Weather payload is missing daily forecast')
  }

  const currentObj = rawCurrent as Record<string, unknown>
  if (!isFiniteNumber(currentObj.temperature_2m) || !isFiniteNumber(currentObj.weather_code)) {
    throw new Error('Weather payload has invalid current measurements')
  }

  const isDay =
    typeof currentObj.is_day === 'number'
      ? currentObj.is_day !== 0
      : typeof currentObj.is_day === 'boolean'
        ? currentObj.is_day
        : true

  const currentMapped = mapWmoWeatherCode(currentObj.weather_code)
  const current: CurrentWeather = {
    tempC: Math.round(currentObj.temperature_2m),
    weatherCode: currentObj.weather_code,
    conditionLabel: currentMapped.label,
    iconKind: currentMapped.iconKind,
    isDay,
  }

  const dailyObj = rawDaily as Record<string, unknown>
  const times = dailyObj.time
  const highs = dailyObj.temperature_2m_max
  const lows = dailyObj.temperature_2m_min
  const codes = dailyObj.weather_code
  const precips = dailyObj.precipitation_probability_max

  if (
    !Array.isArray(times) ||
    !Array.isArray(highs) ||
    !Array.isArray(lows) ||
    !Array.isArray(codes)
  ) {
    throw new Error('Weather payload has invalid daily forecast arrays')
  }

  if (
    times.length === 0 ||
    highs.length < times.length ||
    lows.length < times.length ||
    codes.length < times.length
  ) {
    throw new Error('Weather payload daily forecast arrays are incomplete')
  }

  if (precips !== undefined && !Array.isArray(precips)) {
    throw new Error('Weather payload has invalid precipitation probabilities')
  }

  const dailyByDate: Record<string, DailyForecast> = {}
  for (let i = 0; i < times.length; i++) {
    const dateKey = times[i]
    const highRaw = highs[i]
    const lowRaw = lows[i]
    const codeRaw = codes[i]

    if (
      typeof dateKey !== 'string' ||
      !dateKey.trim() ||
      !isFiniteNumber(highRaw) ||
      !isFiniteNumber(lowRaw) ||
      !isFiniteNumber(codeRaw)
    ) {
      throw new Error(`Weather payload has invalid daily entry at index ${i}`)
    }

    const mapped = mapWmoWeatherCode(codeRaw)
    const precipRaw = precips ? precips[i] : 0
    dailyByDate[dateKey] = {
      dateKey,
      highC: Math.round(highRaw),
      lowC: Math.round(lowRaw),
      weatherCode: codeRaw,
      conditionLabel: mapped.label,
      iconKind: mapped.iconKind,
      precipProbMax: clampPrecipProbability(precipRaw),
    }
  }

  return {
    fetchedAt: new Date().toISOString(),
    locationLabel,
    current,
    dailyByDate,
  }
}

function isValidWeatherData(value: unknown): value is WeatherData {
  if (!value || typeof value !== 'object') return false
  const data = value as Record<string, unknown>
  if (typeof data.fetchedAt !== 'string' || typeof data.locationLabel !== 'string') return false
  if (!data.current || typeof data.current !== 'object') return false
  if (!data.dailyByDate || typeof data.dailyByDate !== 'object') return false

  const current = data.current as Record<string, unknown>
  if (
    !isFiniteNumber(current.tempC) ||
    !isFiniteNumber(current.weatherCode) ||
    typeof current.conditionLabel !== 'string' ||
    typeof current.iconKind !== 'string' ||
    !VALID_ICON_KINDS.has(current.iconKind as WeatherIconKind) ||
    typeof current.isDay !== 'boolean'
  ) {
    return false
  }

  for (const [dateKey, entry] of Object.entries(data.dailyByDate as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') return false
    const day = entry as Record<string, unknown>
    if (
      typeof day.dateKey !== 'string' ||
      day.dateKey !== dateKey ||
      !isFiniteNumber(day.highC) ||
      !isFiniteNumber(day.lowC) ||
      !isFiniteNumber(day.weatherCode) ||
      typeof day.conditionLabel !== 'string' ||
      typeof day.iconKind !== 'string' ||
      !VALID_ICON_KINDS.has(day.iconKind as WeatherIconKind) ||
      !isFiniteNumber(day.precipProbMax)
    ) {
      return false
    }
  }

  return true
}

export function loadCachedWeatherData(): WeatherData | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isValidWeatherData(parsed) ? parsed : null
  } catch {
    return null
  }
}

function saveCachedWeatherData(data: WeatherData): void {
  try {
    localStorage.setItem(WEATHER_CACHE_STORAGE_KEY, JSON.stringify(data))
  } catch {
    // Ignore storage quota issues on kiosk WebView
  }
}

export async function fetchWeatherData(): Promise<WeatherData> {
  const controller = new AbortController()
  const timeoutId = globalThis.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  try {
    const response = await fetch(WEATHER_API_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new Error(`Weather sync returned HTTP ${response.status}`)
    }

    const json: unknown = await response.json()
    const normalized = normalizeOpenMeteoPayload(json, WEATHER_LOCATION_LABEL)
    saveCachedWeatherData(normalized)
    return normalized
  } finally {
    globalThis.clearTimeout(timeoutId)
  }
}
