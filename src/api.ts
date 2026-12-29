import type { CalendarApiResponse, CalendarEvent } from './types.ts'

export const REFRESH_INTERVAL_MS = 15 * 60 * 1000 // 15 minutes matching Apps Script CacheService
const CACHE_STORAGE_KEY = 'family_dashboard_events_cache_v1'
const FETCH_TIMEOUT_MS = 18_000

function sanitizeEvent(raw: unknown, fallbackIndex: number): CalendarEvent | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>

  const start = typeof record.start === 'string' ? record.start : ''
  if (!start) return null

  const title =
    typeof record.title === 'string' && record.title.trim()
      ? record.title.trim()
      : 'Untitled Event'

  const end = typeof record.end === 'string' && record.end ? record.end : start
  const allDay = Boolean(record.allDay)
  const location = typeof record.location === 'string' ? record.location.trim() : ''
  const description = typeof record.description === 'string' ? record.description.trim() : ''
  const scope = record.scope === 'individual' ? 'individual' : 'family'
  const owner =
    typeof record.owner === 'string' && record.owner.trim()
      ? record.owner.trim()
      : scope === 'family'
        ? 'Family'
        : 'Family'
  const id =
    typeof record.id === 'string' && record.id
      ? record.id
      : `evt-${fallbackIndex}-${start}-${title}`

  return {
    id,
    title,
    start,
    end,
    allDay,
    location,
    description,
    scope,
    owner,
  }
}

function normalizePayload(payload: unknown): CalendarApiResponse {
  if (Array.isArray(payload)) {
    const events = payload
      .map((item, idx) => sanitizeEvent(item, idx))
      .filter((item): item is CalendarEvent => item !== null)
    return {
      updatedAt: new Date().toISOString(),
      events,
    }
  }

  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>
    if (typeof obj.error === 'string' && obj.error) {
      throw new Error(obj.error)
    }
    const rawEvents = Array.isArray(obj.events) ? obj.events : []
    const events = rawEvents
      .map((item, idx) => sanitizeEvent(item, idx))
      .filter((item): item is CalendarEvent => item !== null)
    const updatedAt =
      typeof obj.updatedAt === 'string' && obj.updatedAt
        ? obj.updatedAt
        : new Date().toISOString()

    return { updatedAt, events }
  }

  throw new Error('Unexpected response format from calendar endpoint')
}

export function loadCachedCalendarData(): CalendarApiResponse | null {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY)
    if (!raw) return null
    return normalizePayload(JSON.parse(raw))
  } catch {
    return null
  }
}

function saveCachedCalendarData(data: CalendarApiResponse): void {
  try {
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(data))
  } catch {
    // Ignore storage quota issues on kiosk WebView
  }
}

export async function fetchCalendarData(): Promise<CalendarApiResponse> {
  const apiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim()
  if (!apiUrl) {
    throw new Error('Missing VITE_API_URL environment variable')
  }

  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  try {
    const response = await fetch(apiUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new Error(`Calendar sync returned HTTP ${response.status}`)
    }

    const json: unknown = await response.json()
    const normalized = normalizePayload(json)
    saveCachedCalendarData(normalized)
    return normalized
  } finally {
    window.clearTimeout(timeoutId)
  }
}
