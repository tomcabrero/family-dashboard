import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchCalendarData,
  loadCachedCalendarData,
  normalizePayload,
  sanitizeEvent,
} from '../api.ts'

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

const VALID_SAMPLE = {
  updatedAt: '2026-12-30T16:00:00.000Z',
  events: [
    {
      id: 'evt-1',
      title: 'Family Dinner',
      start: '2026-12-30',
      end: '2026-12-31',
      allDay: true,
      location: 'Home',
      description: 'Taco night',
      scope: 'family',
      owner: 'Family',
    },
  ],
}

describe('sanitizeEvent', () => {
  it('returns null for non-object inputs or missing start', () => {
    expect(sanitizeEvent(null, 0)).toBeNull()
    expect(sanitizeEvent('invalid', 0)).toBeNull()
    expect(sanitizeEvent({ title: 'No start' }, 0)).toBeNull()
    expect(sanitizeEvent({ title: 'Empty start', start: '' }, 0)).toBeNull()
  })

  it('defaults blank owner to Unassigned for individual scope and Family for family scope', () => {
    const individual = sanitizeEvent(
      { title: 'Dentist', start: '2026-12-30T10:00:00Z', scope: 'individual', owner: '   ' },
      1,
    )
    const individualMissing = sanitizeEvent(
      { title: 'Checkup', start: '2026-12-30T11:00:00Z', scope: 'individual' },
      2,
    )
    const family = sanitizeEvent(
      { title: 'Game Night', start: '2026-12-30T19:00:00Z', scope: 'family', owner: '' },
      3,
    )
    const defaultScope = sanitizeEvent({ title: 'Errand', start: '2026-12-30T12:00:00Z' }, 4)

    expect(individual?.owner).toBe('Unassigned')
    expect(individualMissing?.owner).toBe('Unassigned')
    expect(family?.owner).toBe('Family')
    expect(defaultScope?.scope).toBe('family')
    expect(defaultScope?.owner).toBe('Family')
  })

  it('trims strings and applies defaults for optional fields', () => {
    const ev = sanitizeEvent(
      {
        title: '   ',
        start: '2026-12-30',
        location: '  Park  ',
        description: '  Bring water  ',
        scope: 'individual',
        owner: '  Maya  ',
      },
      7,
    )

    expect(ev).toEqual({
      id: 'evt-7-2026-12-30-Untitled Event',
      title: 'Untitled Event',
      start: '2026-12-30',
      end: '2026-12-30',
      allDay: false,
      location: 'Park',
      description: 'Bring water',
      scope: 'individual',
      owner: 'Maya',
    })
  })
})

describe('normalizePayload', () => {
  it('accepts a valid object payload and a valid array payload', () => {
    const fromObject = normalizePayload(VALID_SAMPLE)
    expect(fromObject.updatedAt).toBe(VALID_SAMPLE.updatedAt)
    expect(fromObject.events).toHaveLength(1)

    const fromArray = normalizePayload(VALID_SAMPLE.events)
    expect(fromArray.events).toHaveLength(1)
    expect(fromArray.updatedAt).toBeTruthy()
  })

  it('accepts an explicit empty events array', () => {
    const result = normalizePayload({ updatedAt: '2026-12-30T16:00:00.000Z', events: [] })
    expect(result.events).toEqual([])
  })

  it('rejects error objects', () => {
    expect(() => normalizePayload({ error: 'boom' })).toThrow('boom')
  })

  it('rejects empty objects and non-array events', () => {
    expect(() => normalizePayload({})).toThrow('Unexpected response format from calendar endpoint')
    expect(() => normalizePayload({ events: 'bad' })).toThrow(
      'Unexpected response format from calendar endpoint',
    )
    expect(() => normalizePayload({ events: null })).toThrow(
      'Unexpected response format from calendar endpoint',
    )
    expect(() => normalizePayload(null)).toThrow(
      'Unexpected response format from calendar endpoint',
    )
    expect(() => normalizePayload('text')).toThrow(
      'Unexpected response format from calendar endpoint',
    )
  })
})

describe('fetchCalendarData', () => {
  let storage: ReturnType<typeof createStorageStub>

  beforeEach(() => {
    storage = createStorageStub()
    vi.stubGlobal('localStorage', storage)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('fetches from /api/calendar by default and caches valid responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(VALID_SAMPLE),
    })
    vi.stubGlobal('fetch', fetchMock)

    const data = await fetchCalendarData()

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/calendar',
      expect.objectContaining({ method: 'GET' }),
    )
    expect(data.events).toHaveLength(1)
    expect(loadCachedCalendarData()?.events).toEqual(VALID_SAMPLE.events)
  })

  it('preserves localStorage cache when endpoint returns malformed object payload', async () => {
    storage.setItem('family_dashboard_events_cache_v1', JSON.stringify(VALID_SAMPLE))
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({}),
      }),
    )

    await expect(fetchCalendarData()).rejects.toThrow(
      'Unexpected response format from calendar endpoint',
    )
    expect(loadCachedCalendarData()?.events).toHaveLength(1)
    expect(loadCachedCalendarData()?.events[0].id).toBe('evt-1')
  })

  it('preserves localStorage cache when endpoint returns invalid JSON', async () => {
    storage.setItem('family_dashboard_events_cache_v1', JSON.stringify(VALID_SAMPLE))
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.reject(new SyntaxError('Unexpected token')),
      }),
    )

    await expect(fetchCalendarData()).rejects.toThrow('Unexpected token')
    expect(loadCachedCalendarData()?.events).toHaveLength(1)
  })

  it('preserves localStorage cache on HTTP 500', async () => {
    storage.setItem('family_dashboard_events_cache_v1', JSON.stringify(VALID_SAMPLE))
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: () => Promise.resolve({}),
      }),
    )

    await expect(fetchCalendarData()).rejects.toThrow('Calendar sync returned HTTP 500')
    expect(loadCachedCalendarData()?.events).toHaveLength(1)
  })
})
