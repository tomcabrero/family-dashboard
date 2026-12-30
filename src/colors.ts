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
const overflowAssignments = new Map<string, OwnerColorTheme>()

function createOverflowTheme(key: string): OwnerColorTheme {
  const usedIds = new Set(Array.from(overflowAssignments.values(), (theme) => theme.id))
  let hue = Math.round((hashOwnerKey(key) * 137.508) % 360) % 360
  for (let attempt = 0; attempt < 360 && usedIds.has(`overflow-${hue}`); attempt++) {
    hue = Math.round((hue + 137.508) % 360) % 360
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

export function resetOwnerColorStateForTests(): void {
  for (const key of Object.keys(ownerAssignments)) {
    delete ownerAssignments[key]
  }
  Object.assign(ownerAssignments, loadAssignments())
  overflowAssignments.clear()
}

export function getColorForOwner(ownerName: string): OwnerColorTheme {
  const key = normalizeOwnerKey(ownerName)
  if (key === 'family') {
    return FAMILY_THEME
  }

  const existing = ownerAssignments[key]
  if (existing !== undefined) {
    return PERSON_PALETTE[existing]
  }

  const existingOverflow = overflowAssignments.get(key)
  if (existingOverflow !== undefined) {
    return existingOverflow
  }

  const usedSlots = new Set(Object.values(ownerAssignments))
  if (usedSlots.size >= PERSON_PALETTE.length) {
    const theme = createOverflowTheme(key)
    overflowAssignments.set(key, theme)
    return theme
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
  return PERSON_PALETTE[chosenSlot]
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
      theme: getColorForOwner(label),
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
