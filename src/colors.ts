import type { CalendarEvent, OwnerColorTheme } from './types.ts'

const STORAGE_KEY = 'family_dashboard_owner_colors_v1'

const FAMILY_THEME: OwnerColorTheme = {
  id: 'terracotta',
  accent: '#D95D39',
  softBg: '#FEF3EE',
  softBorder: '#F5CBB8',
  badgeBg: '#FCE3D7',
  text: '#8C3116',
}

const FAMILY_THEME_DARK: OwnerColorTheme = {
  id: 'terracotta',
  accent: '#F07552',
  softBg: 'rgba(240, 117, 82, 0.15)',
  softBorder: 'rgba(240, 117, 82, 0.34)',
  badgeBg: 'rgba(240, 117, 82, 0.24)',
  text: '#FCD6C9',
}

const PERSON_PALETTE: readonly OwnerColorTheme[] = [
  {
    id: 'ocean',
    accent: '#2563EB',
    softBg: '#EFF5FF',
    softBorder: '#BFDBFE',
    badgeBg: '#DBEAFE',
    text: '#1E40AF',
  },
  {
    id: 'emerald',
    accent: '#059669',
    softBg: '#ECFDF5',
    softBorder: '#A7F3D0',
    badgeBg: '#D1FAE5',
    text: '#065F46',
  },
  {
    id: 'plum',
    accent: '#7C3AED',
    softBg: '#F5F3FF',
    softBorder: '#DDD6FE',
    badgeBg: '#EDE9FE',
    text: '#5B21B6',
  },
  {
    id: 'amber',
    accent: '#D97706',
    softBg: '#FFFBEB',
    softBorder: '#FDE68A',
    badgeBg: '#FEF3C7',
    text: '#92400E',
  },
  {
    id: 'rose',
    accent: '#DB2777',
    softBg: '#FDF2F8',
    softBorder: '#FBCFE8',
    badgeBg: '#FCE7F3',
    text: '#9D174D',
  },
  {
    id: 'teal',
    accent: '#0D9488',
    softBg: '#F0FDFA',
    softBorder: '#99F6E4',
    badgeBg: '#CCFBF1',
    text: '#115E59',
  },
  {
    id: 'indigo',
    accent: '#4F46E5',
    softBg: '#EEF2FF',
    softBorder: '#C7D2FE',
    badgeBg: '#E0E7FF',
    text: '#3730A3',
  },
  {
    id: 'olive',
    accent: '#65A30D',
    softBg: '#F7FEE7',
    softBorder: '#D9F99D',
    badgeBg: '#ECFCCB',
    text: '#3F6212',
  },
  {
    id: 'crimson',
    accent: '#DC2626',
    softBg: '#FEF2F2',
    softBorder: '#FECACA',
    badgeBg: '#FEE2E2',
    text: '#991B1B',
  },
]

const PERSON_PALETTE_DARK: readonly OwnerColorTheme[] = [
  {
    id: 'ocean',
    accent: '#60A5FA',
    softBg: 'rgba(96, 165, 250, 0.15)',
    softBorder: 'rgba(96, 165, 250, 0.34)',
    badgeBg: 'rgba(96, 165, 250, 0.24)',
    text: '#DBEAFE',
  },
  {
    id: 'emerald',
    accent: '#34D399',
    softBg: 'rgba(52, 211, 153, 0.15)',
    softBorder: 'rgba(52, 211, 153, 0.34)',
    badgeBg: 'rgba(52, 211, 153, 0.24)',
    text: '#D1FAE5',
  },
  {
    id: 'plum',
    accent: '#A78BFA',
    softBg: 'rgba(167, 139, 250, 0.15)',
    softBorder: 'rgba(167, 139, 250, 0.34)',
    badgeBg: 'rgba(167, 139, 250, 0.24)',
    text: '#EDE9FE',
  },
  {
    id: 'amber',
    accent: '#FBBF24',
    softBg: 'rgba(251, 191, 36, 0.15)',
    softBorder: 'rgba(251, 191, 36, 0.34)',
    badgeBg: 'rgba(251, 191, 36, 0.24)',
    text: '#FEF3C7',
  },
  {
    id: 'rose',
    accent: '#F472B6',
    softBg: 'rgba(244, 114, 182, 0.15)',
    softBorder: 'rgba(244, 114, 182, 0.34)',
    badgeBg: 'rgba(244, 114, 182, 0.24)',
    text: '#FCE7F3',
  },
  {
    id: 'teal',
    accent: '#2DD4BF',
    softBg: 'rgba(45, 212, 191, 0.15)',
    softBorder: 'rgba(45, 212, 191, 0.34)',
    badgeBg: 'rgba(45, 212, 191, 0.24)',
    text: '#CCFBF1',
  },
  {
    id: 'indigo',
    accent: '#818CF8',
    softBg: 'rgba(129, 140, 248, 0.15)',
    softBorder: 'rgba(129, 140, 248, 0.34)',
    badgeBg: 'rgba(129, 140, 248, 0.24)',
    text: '#E0E7FF',
  },
  {
    id: 'olive',
    accent: '#A3E635',
    softBg: 'rgba(163, 230, 53, 0.15)',
    softBorder: 'rgba(163, 230, 53, 0.34)',
    badgeBg: 'rgba(163, 230, 53, 0.24)',
    text: '#ECFCCB',
  },
  {
    id: 'crimson',
    accent: '#F87171',
    softBg: 'rgba(248, 113, 113, 0.15)',
    softBorder: 'rgba(248, 113, 113, 0.34)',
    badgeBg: 'rgba(248, 113, 113, 0.24)',
    text: '#FEE2E2',
  },
]

const PRESET_OWNER_SLOTS: Readonly<Record<string, number>> = {
  tomas: 0,
}

export function normalizeOwnerKey(rawOwner: string): string {
  const cleaned = rawOwner
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  return cleaned || 'family'
}

export function getOwnerDisplayName(event: Pick<CalendarEvent, 'owner' | 'scope'>): string {
  const trimmed = (event.owner || '').trim()
  if (!trimmed) {
    return event.scope === 'individual' ? 'Unassigned' : 'Family'
  }
  if (normalizeOwnerKey(trimmed) === 'family') {
    return 'Family'
  }
  return trimmed
}

function hashOwnerKey(key: string): number {
  let hash = 2166136261
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return Math.abs(hash)
}

function loadAssignments(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...PRESET_OWNER_SLOTS }
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object') {
      const result: Record<string, number> = { ...PRESET_OWNER_SLOTS }
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < PERSON_PALETTE.length) {
          result[k] = v
        }
      }
      return result
    }
  } catch {
    // Ignore storage read errors in kiosk environments
  }
  return { ...PRESET_OWNER_SLOTS }
}

function saveAssignments(assignments: Record<string, number>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(assignments))
  } catch {
    // Ignore storage write errors
  }
}

const ownerAssignments: Record<string, number> = loadAssignments()
const overflowHues = new Map<string, number>()

function buildOverflowTheme(hue: number, isDark: boolean): OwnerColorTheme {
  if (isDark) {
    return {
      id: `overflow-${hue}`,
      accent: `hsl(${hue}, 78%, 62%)`,
      softBg: `hsla(${hue}, 70%, 50%, 0.15)`,
      softBorder: `hsla(${hue}, 70%, 55%, 0.35)`,
      badgeBg: `hsla(${hue}, 75%, 52%, 0.25)`,
      text: `hsl(${hue}, 88%, 86%)`,
    }
  }
  return {
    id: `overflow-${hue}`,
    accent: `hsl(${hue}, 70%, 42%)`,
    softBg: `hsl(${hue}, 85%, 96%)`,
    softBorder: `hsl(${hue}, 65%, 83%)`,
    badgeBg: `hsl(${hue}, 75%, 91%)`,
    text: `hsl(${hue}, 70%, 26%)`,
  }
}

function assignOverflowHue(key: string): number {
  const usedIds = new Set(Array.from(overflowHues.values(), (hue) => `overflow-${hue}`))
  let hue = Math.round((hashOwnerKey(key) * 137.508) % 360) % 360
  for (let attempt = 0; attempt < 360 && usedIds.has(`overflow-${hue}`); attempt++) {
    hue = Math.round((hue + 137.508) % 360) % 360
  }
  return hue
}

export function resetOwnerColorStateForTests(): void {
  for (const key of Object.keys(ownerAssignments)) {
    delete ownerAssignments[key]
  }
  Object.assign(ownerAssignments, loadAssignments())
  overflowHues.clear()
}

export function getColorForOwner(ownerName: string, isDark = false): OwnerColorTheme {
  const palette = isDark ? PERSON_PALETTE_DARK : PERSON_PALETTE
  const key = normalizeOwnerKey(ownerName)
  if (key === 'family') {
    return isDark ? FAMILY_THEME_DARK : FAMILY_THEME
  }

  const existing = ownerAssignments[key]
  if (existing !== undefined) {
    return palette[existing]
  }

  const existingOverflowHue = overflowHues.get(key)
  if (existingOverflowHue !== undefined) {
    return buildOverflowTheme(existingOverflowHue, isDark)
  }

  const usedSlots = new Set(Object.values(ownerAssignments))
  if (usedSlots.size >= PERSON_PALETTE.length) {
    const hue = assignOverflowHue(key)
    overflowHues.set(key, hue)
    return buildOverflowTheme(hue, isDark)
  }

  const startSlot = hashOwnerKey(key) % PERSON_PALETTE.length
  let chosenSlot = startSlot

  for (let offset = 0; offset < PERSON_PALETTE.length; offset++) {
    const candidate = (startSlot + offset) % PERSON_PALETTE.length
    if (!usedSlots.has(candidate)) {
      chosenSlot = candidate
      break
    }
  }

  ownerAssignments[key] = chosenSlot
  saveAssignments(ownerAssignments)
  return palette[chosenSlot]
}

export interface OwnerSummary {
  key: string
  label: string
  theme: OwnerColorTheme
  weekCount: number
  isFamily: boolean
}

export function collectOwners(
  allEvents: readonly CalendarEvent[],
  weekEvents: readonly CalendarEvent[],
  isDark = false,
): OwnerSummary[] {
  const labelsByKey = new Map<string, string>()
  const weekCounts = new Map<string, number>()

  // Always include Family first if present anywhere, and track all known owners
  for (const ev of allEvents) {
    const label = getOwnerDisplayName(ev)
    const key = normalizeOwnerKey(label)
    if (!labelsByKey.has(key)) {
      labelsByKey.set(key, label)
    }
  }

  for (const ev of weekEvents) {
    const label = getOwnerDisplayName(ev)
    const key = normalizeOwnerKey(label)
    if (!labelsByKey.has(key)) {
      labelsByKey.set(key, label)
    }
    weekCounts.set(key, (weekCounts.get(key) ?? 0) + 1)
  }

  const summaries: OwnerSummary[] = []
  for (const [key, label] of labelsByKey.entries()) {
    summaries.push({
      key,
      label,
      theme: getColorForOwner(label, isDark),
      weekCount: weekCounts.get(key) ?? 0,
      isFamily: key === 'family',
    })
  }

  summaries.sort((a, b) => {
    if (a.isFamily !== b.isFamily) return a.isFamily ? -1 : 1
    return a.label.localeCompare(b.label)
  })

  return summaries
}
