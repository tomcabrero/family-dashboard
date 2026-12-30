export type ResolvedThemeMode = 'light' | 'dark'

export interface ThemeStatus {
  mode: ResolvedThemeMode
  isDark: boolean
  isManualOverride: boolean
  scheduledMode: ResolvedThemeMode
}

interface StoredThemeOverride {
  mode: ResolvedThemeMode
  windowId: string
}

const STORAGE_KEY = 'family_dashboard_theme_override_v1'
const DAY_START_MINUTES = 6 * 60 + 30 // 06:30 (390)
const NIGHT_START_MINUTES = 20 * 60 // 20:00 (1200)

function getLocalMinutes(now: Date): number {
  return now.getHours() * 60 + now.getMinutes()
}

function formatLocalDateKey(date: Date): string {
  const year = String(date.getFullYear())
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getScheduledThemeMode(now: Date): ResolvedThemeMode {
  const minutes = getLocalMinutes(now)
  return minutes >= NIGHT_START_MINUTES || minutes < DAY_START_MINUTES ? 'dark' : 'light'
}

export function getScheduleWindowId(now: Date): string {
  const minutes = getLocalMinutes(now)
  if (minutes >= DAY_START_MINUTES && minutes < NIGHT_START_MINUTES) {
    return `${formatLocalDateKey(now)}:day`
  }
  if (minutes >= NIGHT_START_MINUTES) {
    return `${formatLocalDateKey(now)}:night`
  }
  const previousDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  return `${formatLocalDateKey(previousDate)}:night`
}

function readStoredOverride(): StoredThemeOverride | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const record = parsed as Record<string, unknown>
    if (
      (record.mode !== 'light' && record.mode !== 'dark') ||
      typeof record.windowId !== 'string' ||
      !record.windowId
    ) {
      return null
    }
    return { mode: record.mode, windowId: record.windowId }
  } catch {
    return null
  }
}

function hasRawStoredOverride(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null
  } catch {
    return false
  }
}

function saveStoredOverride(override: StoredThemeOverride): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(override))
  } catch {
    // Ignore storage write errors in kiosk WebView
  }
}

export function clearManualThemeOverride(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Ignore storage errors in kiosk WebView
  }
}

export function resolveThemeStatus(now: Date): ThemeStatus {
  const scheduledMode = getScheduledThemeMode(now)
  const stored = readStoredOverride()

  if (stored && stored.windowId === getScheduleWindowId(now) && stored.mode !== scheduledMode) {
    return {
      mode: stored.mode,
      isDark: stored.mode === 'dark',
      isManualOverride: true,
      scheduledMode,
    }
  }

  if (stored || hasRawStoredOverride()) {
    clearManualThemeOverride()
  }

  return {
    mode: scheduledMode,
    isDark: scheduledMode === 'dark',
    isManualOverride: false,
    scheduledMode,
  }
}

export function toggleManualThemeOverride(now: Date): ThemeStatus {
  const current = resolveThemeStatus(now)
  const nextMode: ResolvedThemeMode = current.isDark ? 'light' : 'dark'

  if (nextMode === current.scheduledMode) {
    clearManualThemeOverride()
  } else {
    saveStoredOverride({
      mode: nextMode,
      windowId: getScheduleWindowId(now),
    })
  }

  return resolveThemeStatus(now)
}
