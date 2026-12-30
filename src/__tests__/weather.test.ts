import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BROOMFIELD_LAT,
  BROOMFIELD_LON,
  WEATHER_LOCATION_LABEL,
  WEATHER_REFRESH_INTERVAL_MS,
  fetchWeatherData,
  loadCachedWeatherData,
  mapWmoWeatherCode,
  normalizeOpenMeteoPayload,
  renderWeatherIconSvg,
  type WeatherIconKind,
} from '../weather.ts'

function createStorageStub() {
  const store = new Map<string, string>()
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => {
      store.clear()
    },
    get length() {
      return store.size
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
  }
}

function makeValidPayload(overrides: Record<string, unknown> = {}) {
  return {
    current: {
      temperature_2m: 14.6,
      weather_code: 1,
      is_day: 1,
    },
    daily: {
      time: ['2026-12-30', '2026-12-31', '2027-01-01'],
      temperature_2m_max: [18.4, 7.6, -1.2],
      temperature_2m_min: [2.2, -3.7, -8.8],
      weather_code: [0, 61, 73],
      precipitation_probability_max: [null, 135, -10],
    },
    ...overrides,
  }
}

describe('weather', () => {
  let storage: ReturnType<typeof createStorageStub>

  beforeEach(() => {
    storage = createStorageStub()
    vi.stubGlobal('localStorage', storage)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('exports Broomfield location constants and 30-minute refresh interval', () => {
    expect(WEATHER_REFRESH_INTERVAL_MS).toBe(30 * 60 * 1000)
    expect(BROOMFIELD_LAT).toBe(39.9205)
    expect(BROOMFIELD_LON).toBe(-105.0867)
    expect(WEATHER_LOCATION_LABEL).toBe('Broomfield')
  })

  it('maps WMO weather codes to expected labels and icon kinds', () => {
    expect(mapWmoWeatherCode(0)).toEqual({ label: 'Clear', iconKind: 'clear' })
    expect(mapWmoWeatherCode(1)).toEqual({ label: 'Partly Cloudy', iconKind: 'partly-cloudy' })
    expect(mapWmoWeatherCode(2)).toEqual({ label: 'Partly Cloudy', iconKind: 'partly-cloudy' })
    expect(mapWmoWeatherCode(3)).toEqual({ label: 'Overcast', iconKind: 'cloudy' })
    expect(mapWmoWeatherCode(45)).toEqual({ label: 'Fog', iconKind: 'fog' })
    expect(mapWmoWeatherCode(48)).toEqual({ label: 'Fog', iconKind: 'fog' })
    expect(mapWmoWeatherCode(51)).toEqual({ label: 'Drizzle', iconKind: 'drizzle' })
    expect(mapWmoWeatherCode(55)).toEqual({ label: 'Drizzle', iconKind: 'drizzle' })
    expect(mapWmoWeatherCode(57)).toEqual({ label: 'Drizzle', iconKind: 'drizzle' })
    expect(mapWmoWeatherCode(61)).toEqual({ label: 'Rain', iconKind: 'rain' })
    expect(mapWmoWeatherCode(67)).toEqual({ label: 'Rain', iconKind: 'rain' })
    expect(mapWmoWeatherCode(80)).toEqual({ label: 'Rain', iconKind: 'rain' })
    expect(mapWmoWeatherCode(82)).toEqual({ label: 'Rain', iconKind: 'rain' })
    expect(mapWmoWeatherCode(71)).toEqual({ label: 'Snow', iconKind: 'snow' })
    expect(mapWmoWeatherCode(77)).toEqual({ label: 'Snow', iconKind: 'snow' })
    expect(mapWmoWeatherCode(85)).toEqual({ label: 'Snow', iconKind: 'snow' })
    expect(mapWmoWeatherCode(86)).toEqual({ label: 'Snow', iconKind: 'snow' })
    expect(mapWmoWeatherCode(95)).toEqual({ label: 'Storm', iconKind: 'thunder' })
    expect(mapWmoWeatherCode(99)).toEqual({ label: 'Storm', iconKind: 'thunder' })
    expect(mapWmoWeatherCode(404)).toEqual({ label: 'Cloudy', iconKind: 'cloudy' })
  })

  it('renders valid inline SVG icons for every WeatherIconKind', () => {
    const kinds: WeatherIconKind[] = [
      'clear',
      'partly-cloudy',
      'cloudy',
      'fog',
      'drizzle',
      'rain',
      'snow',
      'thunder',
    ]

    for (const kind of kinds) {
      const svg = renderWeatherIconSvg(kind)
      expect(svg).toContain('<svg class="weather-svg-icon" viewBox="0 0 24 24" aria-hidden="true">')
      expect(svg.endsWith('</svg>')).toBe(true)
    }

    const customSvg = renderWeatherIconSvg('clear', 'hero-icon')
    expect(customSvg).toContain('class="hero-icon"')
  })

  it('normalizes Open-Meteo payloads, rounds temps, and clamps precip probability', () => {
    const data = normalizeOpenMeteoPayload(makeValidPayload())

    expect(data.locationLabel).toBe('Broomfield')
    expect(data.current).toEqual({
      tempC: 15,
      weatherCode: 1,
      conditionLabel: 'Partly Cloudy',
      iconKind: 'partly-cloudy',
      isDay: true,
    })
    expect(data.dailyByDate['2026-12-30']).toEqual({
      dateKey: '2026-12-30',
      highC: 18,
      lowC: 2,
      weatherCode: 0,
      conditionLabel: 'Clear',
      iconKind: 'clear',
      precipProbMax: 0,
    })
    expect(data.dailyByDate['2026-12-31']).toEqual({
      dateKey: '2026-12-31',
      highC: 8,
      lowC: -4,
      weatherCode: 61,
      conditionLabel: 'Rain',
      iconKind: 'rain',
      precipProbMax: 100,
    })
    expect(data.dailyByDate['2027-01-01']).toEqual({
      dateKey: '2027-01-01',
      highC: -1,
      lowC: -9,
      weatherCode: 73,
      conditionLabel: 'Snow',
      iconKind: 'snow',
      precipProbMax: 0,
    })
  })

  it('defaults isDay to true and precipProbMax to 0 when optional fields are omitted', () => {
    const data = normalizeOpenMeteoPayload(
      {
        current: { temperature_2m: 9.4, weather_code: 3 },
        daily: {
          time: ['2026-12-30'],
          temperature_2m_max: [12.1],
          temperature_2m_min: [1.9],
          weather_code: [3],
        },
      },
      'Custom City',
    )

    expect(data.locationLabel).toBe('Custom City')
    expect(data.current.isDay).toBe(true)
    expect(data.dailyByDate['2026-12-30'].precipProbMax).toBe(0)
  })

  it('throws on malformed payloads', () => {
    expect(() => normalizeOpenMeteoPayload(null)).toThrow()
    expect(() => normalizeOpenMeteoPayload('bad')).toThrow()
    expect(() => normalizeOpenMeteoPayload({ daily: {} })).toThrow()
    expect(() =>
      normalizeOpenMeteoPayload({ current: { temperature_2m: 10, weather_code: 0 } }),
    ).toThrow()
    expect(() =>
      normalizeOpenMeteoPayload({
        current: { temperature_2m: Number.NaN, weather_code: 0 },
        daily: {
          time: ['2026-12-30'],
          temperature_2m_max: [10],
          temperature_2m_min: [0],
          weather_code: [0],
        },
      }),
    ).toThrow()
    expect(() =>
      normalizeOpenMeteoPayload({
        current: { temperature_2m: 10, weather_code: 0 },
        daily: {
          time: ['2026-12-30', '2026-12-31'],
          temperature_2m_max: [10],
          temperature_2m_min: [0, 1],
          weather_code: [0, 1],
        },
      }),
    ).toThrow()
  })

  it('fetches Open-Meteo data, caches it, and loads it back from localStorage', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => makeValidPayload(),
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchWeatherData()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(
      'https://api.open-meteo.com/v1/forecast?latitude=39.9205&longitude=-105.0867&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=celsius&timezone=America%2FDenver&forecast_days=16',
    )
    expect(init.signal).toBeInstanceOf(AbortSignal)

    const cached = loadCachedWeatherData()
    expect(cached).toEqual(result)
  })

  it('preserves existing cache when fetch returns malformed payload or HTTP error', async () => {
    const goodFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => makeValidPayload(),
    })
    vi.stubGlobal('fetch', goodFetch)
    const initial = await fetchWeatherData()

    const badFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ broken: true }),
    })
    vi.stubGlobal('fetch', badFetch)
    await expect(fetchWeatherData()).rejects.toThrow()
    expect(loadCachedWeatherData()).toEqual(initial)

    const httpErrorFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
    })
    vi.stubGlobal('fetch', httpErrorFetch)
    await expect(fetchWeatherData()).rejects.toThrow('HTTP 503')
    expect(loadCachedWeatherData()).toEqual(initial)
  })

  it('returns null when cached weather data is missing or corrupted', () => {
    expect(loadCachedWeatherData()).toBeNull()
    storage.setItem('family_dashboard_weather_cache_v1', '{not json')
    expect(loadCachedWeatherData()).toBeNull()
    storage.setItem('family_dashboard_weather_cache_v1', JSON.stringify({ current: {} }))
    expect(loadCachedWeatherData()).toBeNull()
  })

  it('aborts fetch after 15 seconds timeout', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('aborted'))
        })
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    const promise = fetchWeatherData()
    const assertion = expect(promise).rejects.toThrow('aborted')
    await vi.advanceTimersByTimeAsync(15_000)
    await assertion
  })
})
