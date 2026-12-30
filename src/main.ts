import '@fontsource-variable/inter'
import './style.css'
import type { CalendarEvent, CalendarViewMode } from './types.ts'
import { fetchCalendarData, loadCachedCalendarData, REFRESH_INTERVAL_MS } from './api.ts'
import { collectOwners, getColorForOwner, getOwnerDisplayName } from './colors.ts'
import {
  addLocalDays,
  formatClock,
  formatDayMonthShort,
  formatDayShortName,
  formatDayViewHeader,
  formatEventTimeLabel,
  formatModalEventDateTime,
  formatSyncStatus,
  formatWeekOffsetLabel,
  formatWeekRange,
  getDisneylandCountdown,
  getEventsForDay,
  getEventsForWeek,
  getMondayOfWeek,
  getMonthCalendarGrid,
  getWeekDays,
  getWeekOffsetForDate,
  isPastLocalDay,
  isSameLocalDay,
  parseEventDate,
  startOfLocalDay,
  toLocalDateKey,
} from './dateUtils.ts'
import {
  fetchWeatherData,
  loadCachedWeatherData,
  renderWeatherIconSvg,
  WEATHER_REFRESH_INTERVAL_MS,
  type WeatherData,
} from './weather.ts'
import { resolveThemeStatus, toggleManualThemeOverride, type ThemeStatus } from './themeMode.ts'
import {
  buildDayTimelineModel,
  DAY_TIMELINE_HOUR_HEIGHT_PX,
  getNowIndicatorTopPx,
  getWeekEventVisualSpec,
} from './timelineLayout.ts'

const IDLE_RESET_MS = 3 * 60 * 1000 // Return to current week after 3 min of touch inactivity
const CLOCK_TICK_MS = 15 * 1000 // Low-power 15s clock check for Android WebView kiosk

const PICKER_WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const

interface AppState {
  events: CalendarEvent[]
  updatedAt: string | null
  viewMode: CalendarViewMode
  weekOffset: number
  selectedDate: Date
  ownerFilterKey: string | null
  selectedEvent: CalendarEvent | null
  monthPickerOpen: boolean
  monthPickerYear: number
  monthPickerMonth: number
  pendingDayAutoScroll: boolean
  themeStatus: ThemeStatus
  weather: WeatherData | null
  isSyncing: boolean
  syncError: string | null
  now: Date
}

const initialNow = new Date()
const cached = loadCachedCalendarData()

const state: AppState = {
  events: cached?.events ?? [],
  updatedAt: cached?.updatedAt ?? null,
  viewMode: 'week',
  weekOffset: 0,
  selectedDate: startOfLocalDay(initialNow),
  ownerFilterKey: null,
  selectedEvent: null,
  monthPickerOpen: false,
  monthPickerYear: initialNow.getFullYear(),
  monthPickerMonth: initialNow.getMonth(),
  pendingDayAutoScroll: false,
  themeStatus: resolveThemeStatus(initialNow),
  weather: loadCachedWeatherData(),
  isSyncing: false,
  syncError: null,
  now: initialNow,
}

const appRoot = document.querySelector<HTMLDivElement>('#app')
if (!appRoot) {
  throw new Error('Missing #app root container')
}

let idleTimerId: number | null = null
let lastFetchedAtMs = 0
let isWeatherSyncing = false
let lastRenderedDayKey = toLocalDateKey(state.now)
let lastModalTriggerSelector: { id: string; start: string } | null = null

function getMinuteKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}:${date.getMinutes()}`
}

let lastMinuteKey = getMinuteKey(state.now)

function syncDocumentTheme(): void {
  document.documentElement.dataset.theme = state.themeStatus.mode
}

function getActiveAnchorDate(): Date {
  if (state.viewMode === 'day') return state.selectedDate
  return state.weekOffset === 0
    ? startOfLocalDay(state.now)
    : getMondayOfWeek(state.now, state.weekOffset)
}

function formatHourAxisLabel(hour: number): string {
  if (hour === 0) return '12 AM'
  if (hour < 12) return `${hour} AM`
  if (hour === 12) return '12 PM'
  return `${hour - 12} PM`
}

function computeSyncLabel(): string {
  if (state.isSyncing) return 'Syncing…'
  if (state.syncError && state.updatedAt) {
    return `Offline · ${formatSyncStatus(state.updatedAt, state.now)}`
  }
  if (state.syncError) return 'Offline · Tap to retry'
  return formatSyncStatus(state.updatedAt, state.now)
}

function openEventModal(ev: CalendarEvent): void {
  lastModalTriggerSelector = { id: ev.id, start: ev.start }
  state.selectedEvent = ev
  scheduleIdleReset()
  render()
  appRoot!.querySelector<HTMLButtonElement>('.modal-close-btn')?.focus()
}

function closeEventModal(): void {
  const trigger = lastModalTriggerSelector
  lastModalTriggerSelector = null
  state.selectedEvent = null
  scheduleIdleReset()
  render()
  if (trigger) {
    const candidates = appRoot!.querySelectorAll<HTMLButtonElement>(
      '[data-event-id][data-event-start]',
    )
    for (const el of candidates) {
      if (el.dataset.eventId === trigger.id && el.dataset.eventStart === trigger.start) {
        el.focus()
        break
      }
    }
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function isAwayFromHome(): boolean {
  return (
    state.viewMode !== 'week' ||
    state.weekOffset !== 0 ||
    state.ownerFilterKey !== null ||
    state.selectedEvent !== null ||
    state.monthPickerOpen
  )
}

function scheduleIdleReset(): void {
  if (idleTimerId !== null) {
    window.clearTimeout(idleTimerId)
    idleTimerId = null
  }

  if (!isAwayFromHome()) return

  idleTimerId = window.setTimeout(() => {
    const now = new Date()
    state.viewMode = 'week'
    state.weekOffset = 0
    state.selectedDate = startOfLocalDay(now)
    state.ownerFilterKey = null
    state.selectedEvent = null
    state.monthPickerOpen = false
    state.pendingDayAutoScroll = false
    lastModalTriggerSelector = null
    state.now = now
    const nextTheme = resolveThemeStatus(now)
    state.themeStatus = nextTheme
    syncDocumentTheme()
    render()
  }, IDLE_RESET_MS)
}

function switchToDayView(targetDate: Date): void {
  const normalized = startOfLocalDay(targetDate)
  state.selectedDate = normalized
  state.weekOffset = getWeekOffsetForDate(normalized, state.now)
  state.viewMode = 'day'
  state.pendingDayAutoScroll = true
  state.monthPickerOpen = false
  scheduleIdleReset()
  render()
}

function switchToWeekView(): void {
  state.weekOffset = getWeekOffsetForDate(state.selectedDate, state.now)
  state.viewMode = 'week'
  state.pendingDayAutoScroll = false
  state.monthPickerOpen = false
  scheduleIdleReset()
  render()
}

function stepNavigation(delta: -1 | 1): void {
  if (state.viewMode === 'day') {
    const nextDate = addLocalDays(state.selectedDate, delta)
    state.selectedDate = nextDate
    state.weekOffset = getWeekOffsetForDate(nextDate, state.now)
    state.pendingDayAutoScroll = true
  } else {
    state.weekOffset += delta
  }
  state.monthPickerOpen = false
  scheduleIdleReset()
  render()
}

function jumpToToday(): void {
  const today = startOfLocalDay(state.now)
  state.weekOffset = 0
  state.selectedDate = today
  state.monthPickerOpen = false
  if (state.viewMode === 'day') {
    state.pendingDayAutoScroll = true
  }
  scheduleIdleReset()
  render()
}

function renderThemeIconSvg(isDark: boolean): string {
  if (isDark) {
    return `
      <svg class="theme-toggle-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4"></circle>
        <path d="M12 2v2"></path>
        <path d="M12 20v2"></path>
        <path d="m4.93 4.93 1.41 1.41"></path>
        <path d="m17.66 17.66 1.41 1.41"></path>
        <path d="M2 12h2"></path>
        <path d="M20 12h2"></path>
        <path d="m6.34 17.66-1.41 1.41"></path>
        <path d="m19.07 4.93-1.41 1.41"></path>
      </svg>
    `
  }
  return `
    <svg class="theme-toggle-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path>
    </svg>
  `
}

function renderCastleSvg(): string {
  return `
    <svg class="disney-castle-svg" viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <!-- Twinkling stars & firework arc -->
      <path d="M18 32 C30 14, 66 14, 78 32" stroke="#FDE68A" stroke-width="1.6" stroke-dasharray="3 4" opacity="0.65" />
      <circle cx="20" cy="24" r="2.2" fill="#FDE68A" />
      <circle cx="75" cy="22" r="2.5" fill="#F9A8D4" />
      <path d="M48 6 L49.6 11.4 L55 13 L49.6 14.6 L48 20 L46.4 14.6 L41 13 L46.4 11.4 Z" fill="#FDE68A" />
      <!-- Central spire -->
      <path d="M48 18 L53 34 H43 L48 18 Z" fill="#FBBF24" />
      <rect x="44" y="34" width="8" height="20" rx="1" fill="#EDE9FE" />
      <!-- Side towers -->
      <path d="M31 31 L36 44 H26 L31 31 Z" fill="#F472B6" />
      <rect x="27" y="44" width="8" height="22" rx="1" fill="#DDD6FE" />
      <path d="M65 31 L70 44 H60 L65 31 Z" fill="#F472B6" />
      <rect x="61" y="44" width="8" height="22" rx="1" fill="#DDD6FE" />
      <!-- Outer turrets -->
      <path d="M18 46 L22 55 H14 L18 46 Z" fill="#FBBF24" />
      <rect x="15" y="55" width="6" height="25" rx="1" fill="#C4B5FD" />
      <path d="M78 46 L82 55 H74 L78 46 Z" fill="#FBBF24" />
      <rect x="75" y="55" width="6" height="25" rx="1" fill="#C4B5FD" />
      <!-- Castle base & archway -->
      <rect x="21" y="54" width="54" height="26" rx="2" fill="#F5F3FF" />
      <path d="M41 80 V66 C41 62 55 62 55 66 V80 Z" fill="#2B2268" />
      <rect x="12" y="79" width="72" height="4" rx="2" fill="#FDE68A" opacity="0.9" />
    </svg>
  `
}

function renderEventCard(ev: CalendarEvent, day: Date, isDark: boolean): string {
  const ownerLabel = getOwnerDisplayName(ev)
  const theme = getColorForOwner(ownerLabel, isDark)
  const timeLabel = formatEventTimeLabel(ev, day)
  const spec = getWeekEventVisualSpec(ev, day)

  const styleAttr = `
    --ev-accent: ${theme.accent};
    --ev-bg: ${theme.softBg};
    --ev-border: ${theme.softBorder};
    --ev-badge-bg: ${theme.badgeBg};
    --ev-ink: ${theme.text};
  `

  if (spec.tier === 'all-day') {
    return `
      <button
        type="button"
        class="event-card tier-all-day is-span-full"
        data-event-id="${escapeHtml(ev.id)}"
        data-event-start="${escapeHtml(ev.start)}"
        style="${styleAttr}"
      >
        <span class="event-allday-tag">${escapeHtml(timeLabel)}</span>
        <span class="event-title">${escapeHtml(ev.title)}</span>
        ${ev.location ? `<span class="event-location">📍 ${escapeHtml(ev.location)}</span>` : ''}
        <span class="event-owner-chip">
          <span class="event-owner-chip-dot"></span>
          ${escapeHtml(ownerLabel)}
        </span>
      </button>
    `
  }

  return `
    <button
      type="button"
      class="event-card tier-${spec.tier} ${spec.spanFullRow ? 'is-span-full' : ''}"
      data-event-id="${escapeHtml(ev.id)}"
      data-event-start="${escapeHtml(ev.start)}"
      style="${styleAttr}"
    >
      <div class="event-top-line">
        <span class="event-time-group">
          <span class="event-time">${escapeHtml(timeLabel)}</span>
          ${
            spec.durationBadge
              ? `<span class="event-duration-pill">${escapeHtml(spec.durationBadge)}</span>`
              : ''
          }
        </span>
        <span class="event-owner-chip">
          <span class="event-owner-chip-dot"></span>
          ${escapeHtml(ownerLabel)}
        </span>
      </div>
      <div class="event-title-line">
        <span class="event-title">${escapeHtml(ev.title)}</span>
        ${ev.location ? `<span class="event-location">📍 ${escapeHtml(ev.location)}</span>` : ''}
      </div>
      <div class="event-duration-bar-track" aria-hidden="true">
        <div class="event-duration-bar-fill" style="width: ${spec.durationBarPercent}%"></div>
      </div>
    </button>
  `
}

function renderDayRow(day: Date, index: number, isDark: boolean): string {
  const isToday = isSameLocalDay(day, state.now)
  const isPast = !isToday && isPastLocalDay(day, state.now)
  const dayKey = toLocalDateKey(day)
  const dayEvents = getEventsForDay(state.events, day, state.ownerFilterKey)
  const forecast = state.weather?.dailyByDate[dayKey]
  const dayHeader = formatDayViewHeader(day, state.now)

  const densityClass =
    dayEvents.length === 0
      ? 'density-empty'
      : dayEvents.length >= 3
        ? 'density-busy'
        : 'density-normal'

  const showMonth = index === 0 || day.getDate() === 1

  return `
    <section
      class="day-row ${densityClass} ${isToday ? 'is-today' : ''} ${isPast ? 'is-past' : ''}"
      data-day="${dayKey}"
    >
      <button
        type="button"
        class="day-badge-col"
        data-open-day="${dayKey}"
        aria-label="Open day view for ${escapeHtml(dayHeader.fullDate)}"
      >
        <span class="day-dow">${escapeHtml(formatDayShortName(day))}</span>
        <div class="day-num-line">
          <span class="day-num">${day.getDate()}</span>
          ${showMonth ? `<span class="day-month">${escapeHtml(formatDayMonthShort(day))}</span>` : ''}
        </div>
        ${isToday ? '<span class="today-tag">Today</span>' : ''}
        ${
          forecast
            ? `<span class="day-weather-mini" title="${escapeHtml(`${forecast.conditionLabel} · High ${forecast.highC}°C / Low ${forecast.lowC}°C`)}">
                ${renderWeatherIconSvg(forecast.iconKind, 'mini-weather-svg')}
                <span>${forecast.highC}°/${forecast.lowC}°</span>
              </span>`
            : ''
        }
      </button>
      <div class="day-events-col">
        ${
          dayEvents.length === 0
            ? `<span class="day-empty-label">${
                state.isSyncing && state.events.length === 0
                  ? 'Loading schedule…'
                  : 'No events scheduled'
              }</span>`
            : `<div class="events-grid ${dayEvents.length === 1 ? 'count-1' : 'count-multi'}">
                ${dayEvents.map((ev) => renderEventCard(ev, day, isDark)).join('')}
              </div>`
        }
      </div>
    </section>
  `
}

function renderDayView(isDark: boolean): { html: string; autoScrollTopPx: number } {
  const day = state.selectedDate
  const dayKey = toLocalDateKey(day)
  const dayHeader = formatDayViewHeader(day, state.now)
  const isToday = isSameLocalDay(day, state.now)
  const dayEvents = getEventsForDay(state.events, day, state.ownerFilterKey)
  const model = buildDayTimelineModel(dayEvents, day, DAY_TIMELINE_HOUR_HEIGHT_PX)
  const forecast = state.weather?.dailyByDate[dayKey]
  const clock = formatClock(state.now)

  const hourRowsHtml = Array.from({ length: 24 }, (_, hour) => {
    const topPx = hour * DAY_TIMELINE_HOUR_HEIGHT_PX
    return `
      <div
        class="day-timeline-hour-row"
        style="top: ${topPx}px; height: ${DAY_TIMELINE_HOUR_HEIGHT_PX}px"
      >
        <span class="day-timeline-hour-label">${formatHourAxisLabel(hour)}</span>
      </div>
    `
  }).join('')

  const allDayHtml =
    model.allDayEvents.length > 0
      ? `
        <div class="day-allday-strip">
          <span class="day-allday-label">All Day</span>
          <div class="day-allday-list">
            ${model.allDayEvents
              .map((ev) => {
                const ownerLabel = getOwnerDisplayName(ev)
                const theme = getColorForOwner(ownerLabel, isDark)
                return `
                  <button
                    type="button"
                    class="day-allday-pill"
                    data-event-id="${escapeHtml(ev.id)}"
                    data-event-start="${escapeHtml(ev.start)}"
                    style="
                      --ev-accent: ${theme.accent};
                      --ev-bg: ${theme.softBg};
                      --ev-border: ${theme.softBorder};
                      --ev-badge-bg: ${theme.badgeBg};
                      --ev-ink: ${theme.text};
                    "
                  >
                    <span class="day-allday-pill-title">${escapeHtml(ev.title)}</span>
                    <span class="event-owner-chip">
                      <span class="event-owner-chip-dot"></span>
                      ${escapeHtml(ownerLabel)}
                    </span>
                  </button>
                `
              })
              .join('')}
          </div>
        </div>
      `
      : ''

  const timedEventsHtml = model.timedEvents
    .map((item) => {
      const ev = item.event
      const ownerLabel = getOwnerDisplayName(ev)
      const theme = getColorForOwner(ownerLabel, isDark)
      const timeLabel = formatEventTimeLabel(ev, day)
      const widthPct = 100 / item.totalColumns
      const leftPct = item.columnIndex * widthPct
      const metaParts: string[] = []
      if (ev.location) metaParts.push(`📍 ${ev.location}`)
      if (ev.description && item.heightPx >= 112)
        metaParts.push(ev.description.replace(/\s+/g, ' '))
      const showMeta = !item.isCompact && item.heightPx >= 88 && metaParts.length > 0

      const styleAttr = `
        top: ${item.topPx}px;
        height: ${item.heightPx}px;
        left: calc(${leftPct}% + 3px);
        width: calc(${widthPct}% - 6px);
        --ev-accent: ${theme.accent};
        --ev-bg: ${theme.softBg};
        --ev-border: ${theme.softBorder};
        --ev-badge-bg: ${theme.badgeBg};
        --ev-ink: ${theme.text};
      `

      if (item.isCompact) {
        return `
          <button
            type="button"
            class="day-timeline-event is-compact"
            data-event-id="${escapeHtml(ev.id)}"
            data-event-start="${escapeHtml(ev.start)}"
            style="${styleAttr}"
          >
            <span class="day-tl-time-group">
              <span class="day-tl-time">${escapeHtml(timeLabel)}</span>
              <span class="event-duration-pill">${escapeHtml(item.durationBadge)}</span>
            </span>
            <span class="day-tl-title">${escapeHtml(ev.title)}</span>
            <span class="event-owner-chip">
              <span class="event-owner-chip-dot"></span>
              ${escapeHtml(ownerLabel)}
            </span>
          </button>
        `
      }

      return `
        <button
          type="button"
          class="day-timeline-event"
          data-event-id="${escapeHtml(ev.id)}"
          data-event-start="${escapeHtml(ev.start)}"
          style="${styleAttr}"
        >
          <div class="day-tl-top">
            <span class="day-tl-time-group">
              <span class="day-tl-time">${escapeHtml(timeLabel)}</span>
              <span class="event-duration-pill">${escapeHtml(item.durationBadge)}</span>
            </span>
            <span class="event-owner-chip">
              <span class="event-owner-chip-dot"></span>
              ${escapeHtml(ownerLabel)}
            </span>
          </div>
          <div class="day-tl-title">${escapeHtml(ev.title)}</div>
          ${showMeta ? `<div class="day-tl-meta">${escapeHtml(metaParts.join(' · '))}</div>` : ''}
        </button>
      `
    })
    .join('')

  const nowLineHtml = isToday
    ? `
      <div
        class="day-now-line"
        style="top: ${getNowIndicatorTopPx(state.now, DAY_TIMELINE_HOUR_HEIGHT_PX)}px"
        aria-hidden="true"
      >
        <span class="day-now-time">${escapeHtml(`${clock.time} ${clock.meridiem}`)}</span>
        <span class="day-now-dot"></span>
        <span class="day-now-rule"></span>
      </div>
    `
    : ''

  const showRelativeBadge =
    dayHeader.eyebrow === 'Today' ||
    dayHeader.eyebrow === 'Tomorrow' ||
    dayHeader.eyebrow === 'Yesterday'

  const html = `
    <section class="day-view-card" aria-label="Day schedule for ${escapeHtml(dayHeader.fullDate)}">
      <div class="day-view-header">
        <div class="day-view-header-left">
          <button type="button" class="day-back-btn" data-action="view-week">
            ← Week
          </button>
          <div class="day-view-title-group">
            <h2 class="day-view-title">${escapeHtml(dayHeader.fullDate)}</h2>
            ${
              showRelativeBadge
                ? `<span class="day-view-badge ${isToday ? 'is-today' : ''}">${escapeHtml(dayHeader.eyebrow)}</span>`
                : ''
            }
          </div>
        </div>
        ${
          forecast
            ? `<div class="day-weather-detail">
                ${renderWeatherIconSvg(forecast.iconKind, 'day-weather-svg')}
                <span>${escapeHtml(forecast.conditionLabel)}</span>
                <span class="day-weather-temps">High ${forecast.highC}°C / Low ${forecast.lowC}°C</span>
                <span class="day-weather-precip">💧 ${forecast.precipProbMax}%</span>
              </div>`
            : ''
        }
      </div>
      ${allDayHtml}
      <div class="day-timeline-scroll" id="day-timeline-scroll">
        <div class="day-timeline-canvas" style="height: ${model.totalHeightPx}px">
          ${hourRowsHtml}
          <div class="day-timeline-events-track">
            ${timedEventsHtml}
          </div>
          ${nowLineHtml}
        </div>
      </div>
    </section>
  `

  return { html, autoScrollTopPx: model.autoScrollTopPx }
}

function renderMonthPickerPopover(isDark: boolean): string {
  if (!state.monthPickerOpen) return ''

  const { monthTitle, cells } = getMonthCalendarGrid(
    state.monthPickerYear,
    state.monthPickerMonth,
    state.now,
  )

  const activeWeekMonday = getMondayOfWeek(state.now, state.weekOffset)
  const activeWeekKeys = new Set(getWeekDays(activeWeekMonday).map((d) => toLocalDateKey(d)))
  const selectedDayKey = toLocalDateKey(state.selectedDate)

  const cellsHtml = cells
    .map((cell) => {
      const classes = ['month-picker-cell']
      if (!cell.inCurrentMonth) classes.push('is-outside')
      if (cell.isToday) classes.push('is-today')
      if (cell.isDisneylandDay) classes.push('is-disney-day')
      if (state.viewMode === 'day' && cell.dateKey === selectedDayKey) {
        classes.push('is-selected-day')
      } else if (state.viewMode === 'week' && activeWeekKeys.has(cell.dateKey)) {
        classes.push('is-in-active-week')
      }

      const dayEvents = getEventsForDay(state.events, cell.date, null)
      const uniqueDots: string[] = []
      const seenColors = new Set<string>()
      for (const ev of dayEvents) {
        const ownerLabel = getOwnerDisplayName(ev)
        const accent = getColorForOwner(ownerLabel, isDark).accent
        if (!seenColors.has(accent)) {
          seenColors.add(accent)
          uniqueDots.push(accent)
          if (uniqueDots.length >= 4) break
        }
      }

      return `
        <button
          type="button"
          class="${classes.join(' ')}"
          data-pick-date="${cell.dateKey}"
          aria-label="${escapeHtml(formatDayViewHeader(cell.date, state.now).fullDate)}${cell.isDisneylandDay ? ' · Disneyland Trip' : ''}"
        >
          <span class="month-picker-num-row">
            <span class="month-picker-day-num">${cell.dayNumber}</span>
            ${cell.isDisneylandDay ? '<span class="month-picker-disney-spark" aria-hidden="true">✨</span>' : ''}
          </span>
          <span class="month-picker-dots" aria-hidden="true">
            ${uniqueDots.map((color) => `<span class="month-picker-dot" style="background: ${color}"></span>`).join('')}
          </span>
        </button>
      `
    })
    .join('')

  return `
    <div class="month-picker-backdrop" data-action="close-month-picker">
      <div class="month-picker-popover" role="dialog" aria-modal="true" aria-label="Choose date">
        <div class="month-picker-header">
          <button
            type="button"
            class="nav-arrow-btn"
            data-action="month-prev"
            aria-label="Previous month"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="15 18 9 12 15 6"></polyline>
            </svg>
          </button>
          <h3 class="month-picker-title">${escapeHtml(monthTitle)}</h3>
          <button
            type="button"
            class="nav-arrow-btn"
            data-action="month-next"
            aria-label="Next month"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </button>
        </div>

        <div class="month-picker-weekdays" aria-hidden="true">
          ${PICKER_WEEKDAYS.map((d) => `<span class="month-picker-dow">${d}</span>`).join('')}
        </div>

        <div class="month-picker-grid">
          ${cellsHtml}
        </div>

        <div class="month-picker-footer">
          <span class="month-picker-legend">Tap date to open ${state.viewMode === 'day' ? 'day' : 'week'} · ✨ Disneyland</span>
          <div class="month-picker-actions">
            <button type="button" class="month-picker-btn is-primary" data-action="nav-today">
              Today
            </button>
            <button type="button" class="month-picker-btn" data-action="close-month-picker">
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  `
}

function renderDisneyFooter(): string {
  const countdown = getDisneylandCountdown(state.now)

  let breakdownText = `${countdown.targetDateLabel} · Anaheim, CA`
  if (!countdown.isTripDay && countdown.weeks >= 1) {
    const weekWord = countdown.weeks === 1 ? 'week' : 'weeks'
    const dayFragment =
      countdown.remainingDaysAfterWeeks > 0
        ? `, ${countdown.remainingDaysAfterWeeks} ${countdown.remainingDaysAfterWeeks === 1 ? 'day' : 'days'}`
        : ''
    breakdownText = `${countdown.targetDateLabel} · ${countdown.weeks} ${weekWord}${dayFragment} away`
  }

  const counterNumber = countdown.isTripDay ? '🎉' : String(countdown.calendarDays)
  const counterLabel = countdown.isTripDay
    ? "It's Today!"
    : countdown.calendarDays === 1
      ? 'Day To Go'
      : 'Days To Go'

  return `
    <footer class="disney-footer" aria-label="Disneyland California Trip Countdown">
      <div class="disney-castle-wrap">
        ${renderCastleSvg()}
      </div>
      <div class="disney-info">
        <span class="disney-eyebrow">✨ Family Trip Countdown</span>
        <h2 class="disney-title">Disneyland California</h2>
        <div class="disney-meta">${escapeHtml(breakdownText)}</div>
        <div class="disney-progress-track" role="progressbar" aria-valuenow="${countdown.progressPercent}" aria-valuemin="0" aria-valuemax="100">
          <div class="disney-progress-fill" style="width: ${countdown.progressPercent}%"></div>
        </div>
      </div>
      <div class="disney-counter-card">
        <span class="disney-days-num">${escapeHtml(counterNumber)}</span>
        <span class="disney-days-label">${escapeHtml(counterLabel)}</span>
      </div>
    </footer>
  `
}

function renderModal(isDark: boolean): string {
  const ev = state.selectedEvent
  if (!ev) return ''

  const ownerLabel = getOwnerDisplayName(ev)
  const theme = getColorForOwner(ownerLabel, isDark)
  const whenText = formatModalEventDateTime(ev)

  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="event-modal-title">
        <div class="modal-accent-bar" style="background: ${theme.accent}"></div>
        <div class="modal-body">
          <div class="modal-header-row">
            <span
              class="modal-owner-badge"
              style="background: ${theme.badgeBg}; color: ${theme.text}; border: 1px solid ${theme.softBorder}"
            >
              <span class="owner-dot" style="--dot-color: ${theme.accent}"></span>
              ${escapeHtml(ownerLabel)}
              ${ev.scope === 'family' ? ' · Family Calendar' : ''}
            </span>
            <button type="button" class="modal-close-btn" data-action="close-modal" aria-label="Close">
              ✕
            </button>
          </div>
          <div class="modal-scroll-content">
            <h3 id="event-modal-title" class="modal-title">${escapeHtml(ev.title)}</h3>
            <div class="modal-detail-list">
              <div class="modal-detail-item">
                <span class="modal-detail-icon">🗓️</span>
                <span>${escapeHtml(whenText)}</span>
              </div>
              ${
                ev.location
                  ? `<div class="modal-detail-item">
                      <span class="modal-detail-icon">📍</span>
                      <span>${escapeHtml(ev.location)}</span>
                    </div>`
                  : ''
              }
            </div>
            ${
              ev.description
                ? `<div class="modal-description">${escapeHtml(ev.description)}</div>`
                : ''
            }
          </div>
        </div>
      </div>
    </div>
  `
}

function renderColdStartError(errorMessage: string): string {
  return `
    <section class="cold-start-error" role="alert">
      <div class="cold-start-error-icon" aria-hidden="true">📡</div>
      <h2 class="cold-start-error-title">Unable to load family schedule</h2>
      <p class="cold-start-error-detail">${escapeHtml(errorMessage)}</p>
      <p class="cold-start-error-hint">Check your Wi-Fi connection and try again.</p>
      <button type="button" class="cold-start-retry-btn" data-action="refresh">
        Tap to Retry
      </button>
    </section>
  `
}

function render(): void {
  const isDark = state.themeStatus.isDark
  const prevScrollTop =
    state.viewMode === 'day' && !state.pendingDayAutoScroll
      ? (appRoot!.querySelector<HTMLElement>('.day-timeline-scroll')?.scrollTop ?? null)
      : null

  const monday = getMondayOfWeek(state.now, state.weekOffset)
  const weekDays = getWeekDays(monday)
  const activeEvents =
    state.viewMode === 'day'
      ? getEventsForDay(state.events, state.selectedDate, null)
      : getEventsForWeek(state.events, weekDays)
  const owners = collectOwners(state.events, activeEvents, isDark)

  const { range, subtitle } = formatWeekRange(weekDays)
  const weekEyebrow = formatWeekOffsetLabel(state.weekOffset)
  const dayHeader = formatDayViewHeader(state.selectedDate, state.now)

  const navEyebrow =
    state.viewMode === 'day'
      ? `${dayHeader.eyebrow} · ${dayHeader.subtitle}`
      : `${weekEyebrow} · ${subtitle}`
  const navTitle = state.viewMode === 'day' ? dayHeader.title : range

  const showTodayButton =
    (state.viewMode === 'week' && state.weekOffset !== 0) ||
    (state.viewMode === 'day' && !isSameLocalDay(state.selectedDate, state.now))

  const clock = formatClock(state.now)
  const syncText = computeSyncLabel()
  const isColdStartError =
    Boolean(state.syncError) &&
    state.updatedAt === null &&
    state.events.length === 0 &&
    !state.isSyncing

  const currentWeather = state.weather?.current ?? null
  const weatherPillHtml = currentWeather
    ? `<span class="header-weather-pill" title="${escapeHtml(`${state.weather!.locationLabel} · ${currentWeather.conditionLabel}`)}">
        ${renderWeatherIconSvg(currentWeather.iconKind, 'header-weather-svg')}
        <span class="header-weather-temp">${currentWeather.tempC}°C</span>
        <span class="header-weather-cond">${escapeHtml(currentWeather.conditionLabel)}</span>
      </span>`
    : ''

  const themeActionLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode'
  const themeFullLabel = state.themeStatus.isManualOverride
    ? `${themeActionLabel} (manual override active)`
    : themeActionLabel

  let mainContentHtml: string
  let dayAutoScrollTopPx = 0

  if (isColdStartError) {
    mainContentHtml = renderColdStartError(state.syncError!)
  } else if (state.viewMode === 'day') {
    const rendered = renderDayView(isDark)
    mainContentHtml = rendered.html
    dayAutoScrollTopPx = rendered.autoScrollTopPx
  } else {
    mainContentHtml = weekDays.map((day, idx) => renderDayRow(day, idx, isDark)).join('')
  }

  lastRenderedDayKey = toLocalDateKey(state.now)

  appRoot!.innerHTML = `
    <header class="kiosk-header">
      <div class="header-top-row">
        <div class="clock-block">
          <div class="clock-time-row">
            <span class="clock-time">${escapeHtml(clock.time)}</span>
            <span class="clock-meridiem">${escapeHtml(clock.meridiem)}</span>
          </div>
          <div class="clock-date-row">
            <span class="clock-date">${escapeHtml(clock.dateText)}</span>
            ${weatherPillHtml}
            <button
              type="button"
              class="sync-pill ${state.syncError ? 'is-offline' : ''} ${state.isSyncing ? 'is-syncing' : ''}"
              data-action="refresh"
              title="Tap to refresh calendar"
            >
              <span class="sync-icon">↻</span>
              <span class="sync-label-text">${escapeHtml(syncText)}</span>
            </button>
          </div>
        </div>

        <nav class="week-nav" aria-label="Calendar Navigation">
          <button
            type="button"
            class="theme-toggle-btn ${state.themeStatus.isManualOverride ? 'is-manual' : ''}"
            data-action="toggle-theme"
            aria-label="${escapeHtml(themeFullLabel)}"
            aria-pressed="${state.themeStatus.isManualOverride ? 'true' : 'false'}"
            title="${escapeHtml(themeFullLabel)}"
          >
            ${renderThemeIconSvg(isDark)}
            ${
              state.themeStatus.isManualOverride
                ? '<span class="theme-manual-badge">Manual</span><span class="theme-manual-dot" aria-hidden="true"></span>'
                : ''
            }
          </button>

          <div class="view-segmented" role="group" aria-label="Calendar view mode">
            <button
              type="button"
              class="view-seg-btn ${state.viewMode === 'week' ? 'is-active' : ''}"
              data-action="view-week"
              aria-pressed="${state.viewMode === 'week' ? 'true' : 'false'}"
            >
              Week
            </button>
            <button
              type="button"
              class="view-seg-btn ${state.viewMode === 'day' ? 'is-active' : ''}"
              data-action="view-day"
              aria-pressed="${state.viewMode === 'day' ? 'true' : 'false'}"
            >
              Day
            </button>
          </div>

          ${
            showTodayButton
              ? `<button type="button" class="today-jump-btn" data-action="nav-today">
                  Today
                </button>`
              : ''
          }

          <div class="week-stepper">
            <button
              type="button"
              class="nav-arrow-btn"
              data-action="nav-prev"
              aria-label="${state.viewMode === 'day' ? 'Previous day' : 'Previous week'}"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="15 18 9 12 15 6"></polyline>
              </svg>
            </button>
            <button
              type="button"
              class="week-title-box"
              data-action="toggle-month-picker"
              aria-expanded="${state.monthPickerOpen ? 'true' : 'false'}"
              aria-haspopup="dialog"
              title="Open month calendar picker"
            >
              <span class="week-eyebrow">${escapeHtml(navEyebrow)}</span>
              <span class="week-range-row">
                <span class="week-range-text">${escapeHtml(navTitle)}</span>
                <span class="week-title-chevron" aria-hidden="true">▾</span>
              </span>
            </button>
            <button
              type="button"
              class="nav-arrow-btn"
              data-action="nav-next"
              aria-label="${state.viewMode === 'day' ? 'Next day' : 'Next week'}"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="9 18 15 12 9 6"></polyline>
              </svg>
            </button>
          </div>
        </nav>
      </div>

      <div class="owner-bar">
        <div class="owner-pills" role="group" aria-label="Filter by family member">
          <button
            type="button"
            class="owner-pill is-all-pill ${state.ownerFilterKey === null ? 'is-active' : ''}"
            aria-pressed="${state.ownerFilterKey === null ? 'true' : 'false'}"
            data-owner-filter=""
          >
            <span>Everyone</span>
            <span class="owner-count">${activeEvents.length}</span>
          </button>
          ${owners
            .map((owner) => {
              const isActive = state.ownerFilterKey === owner.key
              return `
                <button
                  type="button"
                  class="owner-pill ${isActive ? 'is-active' : ''}"
                  aria-pressed="${isActive ? 'true' : 'false'}"
                  data-owner-filter="${escapeHtml(owner.key)}"
                  style="
                    --dot-color: ${owner.theme.accent};
                    --pill-accent: ${owner.theme.accent};
                    --pill-bg: ${owner.theme.badgeBg};
                    --pill-ink: ${owner.theme.text};
                  "
                >
                  <span class="owner-dot"></span>
                  <span>${escapeHtml(owner.label)}</span>
                  <span class="owner-count">${owner.weekCount}</span>
                </button>
              `
            })
            .join('')}
        </div>
        <span class="swipe-hint">Swipe ◀ ▶ to change ${state.viewMode === 'day' ? 'day' : 'week'}</span>
      </div>
    </header>

    <main class="week-stack" id="week-touch-surface">
      ${mainContentHtml}
    </main>

    ${renderDisneyFooter()}
    ${renderMonthPickerPopover(isDark)}
    ${renderModal(isDark)}
  `

  if (state.viewMode === 'day') {
    const scrollEl = appRoot!.querySelector<HTMLElement>('.day-timeline-scroll')
    if (scrollEl) {
      if (state.pendingDayAutoScroll) {
        scrollEl.scrollTop = dayAutoScrollTopPx
        state.pendingDayAutoScroll = false
      } else if (prevScrollTop !== null) {
        scrollEl.scrollTop = prevScrollTop
      }
    } else if (state.pendingDayAutoScroll && !isColdStartError) {
      state.pendingDayAutoScroll = false
    }
  }
}

async function refreshCalendar(): Promise<void> {
  if (state.isSyncing) return
  state.isSyncing = true
  render()

  try {
    const fresh = await fetchCalendarData()
    state.events = fresh.events
    if (state.selectedEvent !== null) {
      const prev = state.selectedEvent
      const match =
        state.events.find((ev) => ev.id === prev.id && ev.start === prev.start) ??
        state.events.find((ev) => ev.id === prev.id)
      state.selectedEvent = match ?? null
      if (state.selectedEvent === null) {
        lastModalTriggerSelector = null
      }
    }
    state.updatedAt = fresh.updatedAt
    state.syncError = null
    lastFetchedAtMs = Date.now()
  } catch (err) {
    state.syncError = err instanceof Error ? err.message : 'Unable to reach calendar service'
  } finally {
    state.isSyncing = false
    state.now = new Date()
    render()
  }
}

async function refreshWeather(): Promise<void> {
  if (isWeatherSyncing) return
  isWeatherSyncing = true
  try {
    const fresh = await fetchWeatherData()
    state.weather = fresh
    render()
  } catch {
    // Keep existing cached weather silently; never block or break calendar UI
  } finally {
    isWeatherSyncing = false
  }
}

// Event Delegation for Touch & Click Interactions
appRoot.addEventListener('click', (e) => {
  const target = e.target as HTMLElement | null
  if (!target) return

  // Month picker date selection
  const pickDateBtn = target.closest<HTMLElement>('[data-pick-date]')
  if (pickDateBtn) {
    const rawDate = pickDateBtn.dataset.pickDate
    if (rawDate) {
      const picked = parseEventDate(rawDate)
      state.monthPickerOpen = false
      if (state.viewMode === 'day') {
        state.selectedDate = picked
        state.weekOffset = getWeekOffsetForDate(picked, state.now)
        state.pendingDayAutoScroll = true
      } else {
        state.selectedDate = picked
        state.weekOffset = getWeekOffsetForDate(picked, state.now)
      }
      scheduleIdleReset()
      render()
    }
    return
  }

  // Day badge tap in Week View -> open Day View for that date
  const openDayBtn = target.closest<HTMLElement>('[data-open-day]')
  if (openDayBtn) {
    const rawDate = openDayBtn.dataset.openDay
    if (rawDate) {
      switchToDayView(parseEventDate(rawDate))
    }
    return
  }

  // Actions
  const actionEl = target.closest<HTMLElement>('[data-action]')
  if (actionEl) {
    const action = actionEl.dataset.action
    if (action === 'close-modal') {
      if (target === actionEl || actionEl.classList.contains('modal-close-btn')) {
        closeEventModal()
      }
      return
    }
    if (action === 'close-month-picker') {
      if (target === actionEl || !actionEl.classList.contains('month-picker-backdrop')) {
        state.monthPickerOpen = false
        scheduleIdleReset()
        render()
        appRoot!.querySelector<HTMLButtonElement>('.week-title-box')?.focus()
      }
      return
    }
    if (action === 'toggle-month-picker') {
      if (state.monthPickerOpen) {
        state.monthPickerOpen = false
      } else {
        const anchor = getActiveAnchorDate()
        state.monthPickerYear = anchor.getFullYear()
        state.monthPickerMonth = anchor.getMonth()
        state.monthPickerOpen = true
      }
      scheduleIdleReset()
      render()
      return
    }
    if (action === 'month-prev') {
      state.monthPickerMonth -= 1
      if (state.monthPickerMonth < 0) {
        state.monthPickerMonth = 11
        state.monthPickerYear -= 1
      }
      scheduleIdleReset()
      render()
      return
    }
    if (action === 'month-next') {
      state.monthPickerMonth += 1
      if (state.monthPickerMonth > 11) {
        state.monthPickerMonth = 0
        state.monthPickerYear += 1
      }
      scheduleIdleReset()
      render()
      return
    }
    if (action === 'toggle-theme') {
      state.themeStatus = toggleManualThemeOverride(state.now)
      syncDocumentTheme()
      render()
      return
    }
    if (action === 'view-week') {
      if (state.viewMode !== 'week') {
        switchToWeekView()
      }
      return
    }
    if (action === 'view-day') {
      if (state.viewMode !== 'day') {
        const targetDay =
          state.weekOffset === 0
            ? startOfLocalDay(state.now)
            : getMondayOfWeek(state.now, state.weekOffset)
        switchToDayView(targetDay)
      }
      return
    }
    if (action === 'nav-prev') {
      stepNavigation(-1)
      return
    }
    if (action === 'nav-next') {
      stepNavigation(1)
      return
    }
    if (action === 'nav-today') {
      jumpToToday()
      return
    }
    if (action === 'refresh') {
      void refreshCalendar()
      void refreshWeather()
      return
    }
  }

  // Owner filter pill
  const filterBtn = target.closest<HTMLElement>('[data-owner-filter]')
  if (filterBtn) {
    const rawKey = filterBtn.dataset.ownerFilter ?? ''
    if (!rawKey || state.ownerFilterKey === rawKey) {
      state.ownerFilterKey = null
    } else {
      state.ownerFilterKey = rawKey
    }
    scheduleIdleReset()
    render()
    return
  }

  // Event card / timeline block / all-day pill tap -> open detail modal
  const eventCard = target.closest<HTMLElement>('[data-event-id]')
  if (eventCard) {
    const id = eventCard.dataset.eventId
    const start = eventCard.dataset.eventStart
    const found = state.events.find((ev) => ev.id === id && ev.start === start)
    if (found) {
      openEventModal(found)
    }
  }
})

// Horizontal Touch Swipe Navigation (coexists cleanly with vertical Day View scrolling)
let touchStartX = 0
let touchStartY = 0
let touchTracking = false

appRoot.addEventListener(
  'touchstart',
  (e) => {
    // Keep active Day View scrolling / browsing alive across idle timeout
    if (isAwayFromHome()) {
      scheduleIdleReset()
    }
    if (state.selectedEvent || state.monthPickerOpen || e.touches.length !== 1) {
      touchTracking = false
      return
    }
    const touch = e.touches[0]
    touchStartX = touch.clientX
    touchStartY = touch.clientY
    touchTracking = true
  },
  { passive: true },
)

appRoot.addEventListener(
  'touchend',
  (e) => {
    if (!touchTracking || e.changedTouches.length !== 1) return
    touchTracking = false

    const touch = e.changedTouches[0]
    const dx = touch.clientX - touchStartX
    const dy = touch.clientY - touchStartY

    // Strict horizontal threshold avoids colliding with vertical Day View timeline scrolling
    if (Math.abs(dx) >= 80 && Math.abs(dx) > Math.abs(dy) * 1.8) {
      stepNavigation(dx < 0 ? 1 : -1)
    }
  },
  { passive: true },
)

// Keyboard support for desktop testing (Left/Right arrows, Escape, Tab trap in modal)
window.addEventListener('keydown', (e) => {
  if (state.selectedEvent) {
    if (e.key === 'Escape') {
      closeEventModal()
      return
    }
    if (e.key === 'Tab') {
      const modalSheet = appRoot!.querySelector<HTMLElement>('.modal-sheet')
      if (!modalSheet) return
      const focusable = Array.from(
        modalSheet.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null)
      if (focusable.length === 0) {
        e.preventDefault()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (e.shiftKey) {
        if (active === first || !modalSheet.contains(active)) {
          e.preventDefault()
          last.focus()
        }
      } else if (active === last || !modalSheet.contains(active)) {
        e.preventDefault()
        first.focus()
      }
    }
    return
  }

  if (state.monthPickerOpen) {
    if (e.key === 'Escape') {
      state.monthPickerOpen = false
      scheduleIdleReset()
      render()
      appRoot!.querySelector<HTMLButtonElement>('.week-title-box')?.focus()
    }
    return
  }

  if (e.key === 'ArrowLeft') {
    stepNavigation(-1)
  } else if (e.key === 'ArrowRight') {
    stepNavigation(1)
  }
})

// Live Clock, Auto Night Mode, Day View Now Line & Midnight Rollover Check
window.setInterval(() => {
  const now = new Date()
  const minuteKey = getMinuteKey(now)
  if (minuteKey !== lastMinuteKey) {
    lastMinuteKey = minuteKey
    state.now = now

    const nextTheme = resolveThemeStatus(now)
    const themeChanged =
      nextTheme.mode !== state.themeStatus.mode ||
      nextTheme.isManualOverride !== state.themeStatus.isManualOverride
    state.themeStatus = nextTheme
    syncDocumentTheme()

    if (themeChanged || toLocalDateKey(now) !== lastRenderedDayKey) {
      render()
      return
    }

    const clock = formatClock(now)
    const timeEl = appRoot!.querySelector<HTMLElement>('.clock-time')
    const meridiemEl = appRoot!.querySelector<HTMLElement>('.clock-meridiem')
    const dateEl = appRoot!.querySelector<HTMLElement>('.clock-date')
    const syncLabelEl = appRoot!.querySelector<HTMLElement>('.sync-label-text')
    if (timeEl) timeEl.textContent = clock.time
    if (meridiemEl) meridiemEl.textContent = clock.meridiem
    if (dateEl) dateEl.textContent = clock.dateText
    if (syncLabelEl) syncLabelEl.textContent = computeSyncLabel()

    const nowLineEl = appRoot!.querySelector<HTMLElement>('.day-now-line')
    if (nowLineEl) {
      nowLineEl.style.top = `${getNowIndicatorTopPx(now, DAY_TIMELINE_HOUR_HEIGHT_PX)}px`
      const nowTimeEl = nowLineEl.querySelector<HTMLElement>('.day-now-time')
      if (nowTimeEl) nowTimeEl.textContent = `${clock.time} ${clock.meridiem}`
    }
  }
}, CLOCK_TICK_MS)

// 15-Minute Calendar Auto-Refresh + 30-Minute Weather Auto-Refresh + Reconnect Recovery
window.setInterval(() => {
  void refreshCalendar()
}, REFRESH_INTERVAL_MS)

window.setInterval(() => {
  void refreshWeather()
}, WEATHER_REFRESH_INTERVAL_MS)

window.addEventListener('online', () => {
  void refreshCalendar()
  void refreshWeather()
})

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - lastFetchedAtMs > 5 * 60 * 1000) {
    state.now = new Date()
    state.themeStatus = resolveThemeStatus(state.now)
    syncDocumentTheme()
    void refreshCalendar()
    void refreshWeather()
  }
})

// Initial boot: apply theme, render cached schedule & weather immediately, then fetch live data
syncDocumentTheme()
render()
void refreshCalendar()
void refreshWeather()
