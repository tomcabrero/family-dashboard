import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearManualThemeOverride,
  getScheduledThemeMode,
  getScheduleWindowId,
  resolveThemeStatus,
  toggleManualThemeOverride,
} from '../themeMode.ts'

const OVERRIDE_KEY = 'family_dashboard_theme_override_v1'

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

describe('themeMode', () => {
  let storage: ReturnType<typeof createStorageStub>

  beforeEach(() => {
    storage = createStorageStub()
    vi.stubGlobal('localStorage', storage)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('switches scheduled mode at exact 6:30 AM and 8:00 PM local boundaries', () => {
    expect(getScheduledThemeMode(new Date(2026, 11, 30, 6, 29))).toBe('dark')
    expect(getScheduledThemeMode(new Date(2026, 11, 30, 6, 30))).toBe('light')
    expect(getScheduledThemeMode(new Date(2026, 11, 30, 12, 0))).toBe('light')
    expect(getScheduledThemeMode(new Date(2026, 11, 30, 19, 59))).toBe('light')
    expect(getScheduledThemeMode(new Date(2026, 11, 30, 20, 0))).toBe('dark')
    expect(getScheduledThemeMode(new Date(2026, 11, 30, 23, 59))).toBe('dark')
    expect(getScheduledThemeMode(new Date(2026, 11, 31, 0, 0))).toBe('dark')
  })

  it('assigns consistent window IDs across midnight and year boundaries', () => {
    expect(getScheduleWindowId(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31:night')
    expect(getScheduleWindowId(new Date(2027, 0, 1, 1, 0))).toBe('2026-12-31:night')
    expect(getScheduleWindowId(new Date(2027, 0, 1, 6, 29))).toBe('2026-12-31:night')
    expect(getScheduleWindowId(new Date(2027, 0, 1, 6, 30))).toBe('2027-01-01:day')
    expect(getScheduleWindowId(new Date(2027, 0, 1, 19, 59))).toBe('2027-01-01:day')
    expect(getScheduleWindowId(new Date(2027, 0, 1, 20, 0))).toBe('2027-01-01:night')
  })

  it('keeps an evening manual override alive past midnight and auto-clears at 6:30 AM', () => {
    const lateEvening = new Date(2026, 11, 30, 23, 30)
    const toggled = toggleManualThemeOverride(lateEvening)
    expect(toggled).toEqual({
      mode: 'light',
      isDark: false,
      isManualOverride: true,
      scheduledMode: 'dark',
    })
    expect(storage.getItem(OVERRIDE_KEY)).not.toBeNull()

    const afterMidnight = new Date(2026, 11, 31, 1, 0)
    expect(resolveThemeStatus(afterMidnight)).toEqual({
      mode: 'light',
      isDark: false,
      isManualOverride: true,
      scheduledMode: 'dark',
    })

    const justBeforeMorning = new Date(2026, 11, 31, 6, 29)
    expect(resolveThemeStatus(justBeforeMorning)).toEqual({
      mode: 'light',
      isDark: false,
      isManualOverride: true,
      scheduledMode: 'dark',
    })

    const morningTransition = new Date(2026, 11, 31, 6, 30)
    expect(resolveThemeStatus(morningTransition)).toEqual({
      mode: 'light',
      isDark: false,
      isManualOverride: false,
      scheduledMode: 'light',
    })
    expect(storage.getItem(OVERRIDE_KEY)).toBeNull()
  })

  it('auto-clears a daytime manual override at 8:00 PM', () => {
    const afternoon = new Date(2026, 11, 30, 15, 0)
    expect(toggleManualThemeOverride(afternoon)).toEqual({
      mode: 'dark',
      isDark: true,
      isManualOverride: true,
      scheduledMode: 'light',
    })

    expect(resolveThemeStatus(new Date(2026, 11, 30, 19, 59))).toEqual({
      mode: 'dark',
      isDark: true,
      isManualOverride: true,
      scheduledMode: 'light',
    })

    expect(resolveThemeStatus(new Date(2026, 11, 30, 20, 0))).toEqual({
      mode: 'dark',
      isDark: true,
      isManualOverride: false,
      scheduledMode: 'dark',
    })
    expect(storage.getItem(OVERRIDE_KEY)).toBeNull()
  })

  it('clears manual override when toggled back to the scheduled mode', () => {
    const evening = new Date(2026, 11, 30, 21, 0)
    expect(toggleManualThemeOverride(evening).isManualOverride).toBe(true)
    expect(toggleManualThemeOverride(evening)).toEqual({
      mode: 'dark',
      isDark: true,
      isManualOverride: false,
      scheduledMode: 'dark',
    })
    expect(storage.getItem(OVERRIDE_KEY)).toBeNull()
  })

  it('clears stale or corrupted overrides from localStorage', () => {
    storage.setItem(OVERRIDE_KEY, '{corrupt')
    expect(resolveThemeStatus(new Date(2026, 11, 30, 10, 0))).toEqual({
      mode: 'light',
      isDark: false,
      isManualOverride: false,
      scheduledMode: 'light',
    })
    expect(storage.getItem(OVERRIDE_KEY)).toBeNull()

    storage.setItem(OVERRIDE_KEY, JSON.stringify({ mode: 'light', windowId: '2026-12-30:day' }))
    expect(resolveThemeStatus(new Date(2026, 11, 30, 10, 0)).isManualOverride).toBe(false)
    expect(storage.getItem(OVERRIDE_KEY)).toBeNull()

    toggleManualThemeOverride(new Date(2026, 11, 30, 10, 0))
    expect(storage.getItem(OVERRIDE_KEY)).not.toBeNull()
    clearManualThemeOverride()
    expect(storage.getItem(OVERRIDE_KEY)).toBeNull()
  })
})
