import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  collectOwners,
  getColorForOwner,
  getOwnerDisplayName,
  normalizeOwnerKey,
  resetOwnerColorStateForTests,
} from '../colors.ts'
import type { CalendarEvent } from '../types.ts'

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

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'evt-1',
    title: 'Sample',
    start: '2026-12-30',
    end: '2026-12-31',
    allDay: true,
    location: '',
    description: '',
    scope: 'family',
    owner: 'Family',
    ...overrides,
  }
}

describe('colors', () => {
  let storage: ReturnType<typeof createStorageStub>

  beforeEach(() => {
    storage = createStorageStub()
    vi.stubGlobal('localStorage', storage)
    resetOwnerColorStateForTests()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('normalizes diacritics, case, whitespace, and empty keys', () => {
    expect(normalizeOwnerKey('  Tomás  ')).toBe('tomas')
    expect(normalizeOwnerKey('Sofía')).toBe('sofia')
    expect(normalizeOwnerKey('José')).toBe('jose')
    expect(normalizeOwnerKey('   ')).toBe('family')
  })

  it('returns Unassigned for blank individual events and Family for blank family events', () => {
    expect(getOwnerDisplayName({ owner: '', scope: 'individual' })).toBe('Unassigned')
    expect(getOwnerDisplayName({ owner: '   ', scope: 'individual' })).toBe('Unassigned')
    expect(getOwnerDisplayName({ owner: '', scope: 'family' })).toBe('Family')
    expect(getOwnerDisplayName({ owner: '  family  ', scope: 'individual' })).toBe('Family')
    expect(getOwnerDisplayName({ owner: '  Elena  ', scope: 'individual' })).toBe('Elena')
  })

  it('assigns preset terracotta for Family and ocean for Tomas regardless of diacritics', () => {
    const familyTheme = getColorForOwner('Family')
    const tomasTheme = getColorForOwner('Tomas')
    const tomasAccentTheme = getColorForOwner('Tomás')

    expect(familyTheme.id).toBe('terracotta')
    expect(tomasTheme.id).toBe('ocean')
    expect(tomasAccentTheme).toEqual(tomasTheme)
  })

  it('persists palette assignments in localStorage across resets', () => {
    const first = getColorForOwner('Elena')
    resetOwnerColorStateForTests()
    const reloaded = getColorForOwner('Elena')

    expect(reloaded).toEqual(first)
  })

  it('assigns collision-free deterministic overflow themes for 12 distinct owners', () => {
    const owners = [
      'Tomas',
      'Elena',
      'Maya',
      'Lucas',
      'Sofia',
      'Mateo',
      'Clara',
      'Diego',
      'Nora',
      'Leo',
      'Iris',
      'Hugo',
    ]

    const themes = owners.map((name) => getColorForOwner(name))
    const uniqueIds = new Set(themes.map((t) => t.id))
    const uniqueAccents = new Set(themes.map((t) => t.accent))

    expect(uniqueIds.size).toBe(12)
    expect(uniqueAccents.size).toBe(12)

    // First 9 fill the base palette; last 3 use overflow HSL themes
    for (const overflowTheme of themes.slice(9)) {
      expect(overflowTheme.id).toMatch(/^overflow-\d+$/)
      expect(overflowTheme.accent).toMatch(/^hsl\(\d+, \d+%, \d+%\)$/)
      expect(overflowTheme.softBg).toMatch(/^hsl\(\d+, \d+%, \d+%\)$/)
      expect(overflowTheme.softBorder).toMatch(/^hsl\(\d+, \d+%, \d+%\)$/)
      expect(overflowTheme.badgeBg).toMatch(/^hsl\(\d+, \d+%, \d+%\)$/)
      expect(overflowTheme.text).toMatch(/^hsl\(\d+, \d+%, \d+%\)$/)
    }

    // Subsequent calls return cached overflow themes deterministically
    expect(getColorForOwner('Leo')).toEqual(themes[9])
    expect(getColorForOwner('Iris')).toEqual(themes[10])
    expect(getColorForOwner('Hugo')).toEqual(themes[11])
  })

  it('collects owners with Family first and labels blank individual events as Unassigned', () => {
    const allEvents = [
      makeEvent({ id: '1', scope: 'individual', owner: 'Maya' }),
      makeEvent({ id: '2', scope: 'individual', owner: '' }),
      makeEvent({ id: '3', scope: 'family', owner: 'Family' }),
      makeEvent({ id: '4', scope: 'individual', owner: 'Elena' }),
    ]
    const weekEvents = [allEvents[0], allEvents[1], allEvents[2]]

    const summaries = collectOwners(allEvents, weekEvents)
    expect(summaries.map((s) => s.label)).toEqual(['Family', 'Elena', 'Maya', 'Unassigned'])
    expect(summaries.map((s) => s.weekCount)).toEqual([1, 0, 1, 1])
  })

  it('returns dark-mode adapted palettes for Family, preset owners, and overflow HSL owners', () => {
    const familyLight = getColorForOwner('Family')
    const familyDark = getColorForOwner('Family', true)
    expect(familyDark.id).toBe(familyLight.id)
    expect(familyDark.accent).toBe('#F07552')
    expect(familyDark.softBg).toMatch(/^rgba\(/)
    expect(familyDark.softBorder).toMatch(/^rgba\(/)
    expect(familyDark.badgeBg).toMatch(/^rgba\(/)
    expect(familyDark.text).toBe('#FCD6C9')

    const tomasDark = getColorForOwner('Tomas', true)
    expect(tomasDark.id).toBe('ocean')
    expect(tomasDark.accent).toBe('#60A5FA')
    expect(tomasDark.text).toBe('#DBEAFE')

    const owners = [
      'Tomas',
      'Elena',
      'Maya',
      'Lucas',
      'Sofia',
      'Mateo',
      'Clara',
      'Diego',
      'Nora',
      'Leo',
      'Iris',
      'Hugo',
    ]
    const lightThemes = owners.map((name) => getColorForOwner(name, false))
    const darkThemes = owners.map((name) => getColorForOwner(name, true))

    // All 12 owners share identical theme ids between light and dark modes
    expect(darkThemes.map((t) => t.id)).toEqual(lightThemes.map((t) => t.id))

    const expectedBaseAccents = new Set([
      '#60A5FA',
      '#34D399',
      '#A78BFA',
      '#FBBF24',
      '#F472B6',
      '#2DD4BF',
      '#818CF8',
      '#A3E635',
      '#F87171',
    ])
    for (const theme of darkThemes.slice(0, 9)) {
      expect(expectedBaseAccents.has(theme.accent)).toBe(true)
      expect(theme.softBg).toMatch(/^rgba\(/)
      expect(theme.softBorder).toMatch(/^rgba\(/)
      expect(theme.badgeBg).toMatch(/^rgba\(/)
    }

    for (const overflowDark of darkThemes.slice(9)) {
      expect(overflowDark.id).toMatch(/^overflow-\d+$/)
      expect(overflowDark.accent).toMatch(/^hsl\(\d+, 78%, 62%\)$/)
      expect(overflowDark.softBg).toMatch(/^hsla\(\d+, 70%, 50%, 0\.15\)$/)
      expect(overflowDark.softBorder).toMatch(/^hsla\(\d+, 70%, 55%, 0\.35\)$/)
      expect(overflowDark.badgeBg).toMatch(/^hsla\(\d+, 75%, 52%, 0\.25\)$/)
      expect(overflowDark.text).toMatch(/^hsl\(\d+, 88%, 86%\)$/)
    }

    const darkSummaries = collectOwners(
      [makeEvent({ id: '1', scope: 'family', owner: 'Family' })],
      [],
      true,
    )
    expect(darkSummaries[0].theme).toEqual(familyDark)
  })
})
