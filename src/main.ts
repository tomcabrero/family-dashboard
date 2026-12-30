import '@fontsource-variable/inter'
import './style.css'
import type { CalendarEvent } from './types.ts'
import { fetchCalendarData, loadCachedCalendarData, REFRESH_INTERVAL_MS } from './api.ts'
import { collectOwners, getColorForOwner, getOwnerDisplayName } from './colors.ts'
import {
  formatClock,
  formatDayMonthShort,
  formatDayShortName,
  formatEventTimeLabel,
  formatModalEventDateTime,
  formatSyncStatus,
  formatWeekOffsetLabel,
  formatWeekRange,
  getDisneylandCountdown,
  getEventsForDay,
  getEventsForWeek,
  getMondayOfWeek,
  getWeekDays,
  isPastLocalDay,
  isSameLocalDay,
  toLocalDateKey,
} from './dateUtils.ts'

const IDLE_RESET_MS = 3 * 60 * 1000 // Return to current week after 3 min of touch inactivity
const CLOCK_TICK_MS = 15 * 1000 // Low-power 15s clock check for Android WebView kiosk

interface AppState {
  events: CalendarEvent[]
  updatedAt: string | null
  weekOffset: number
  ownerFilterKey: string | null
  selectedEvent: CalendarEvent | null
  isSyncing: boolean
  syncError: string | null
  now: Date
}

const cached = loadCachedCalendarData()

const state: AppState = {
  events: cached?.events ?? [],
  updatedAt: cached?.updatedAt ?? null,
  weekOffset: 0,
  ownerFilterKey: null,
  selectedEvent: null,
  isSyncing: false,
  syncError: null,
  now: new Date(),
}

const appRoot = document.querySelector<HTMLDivElement>('#app')
if (!appRoot) {
  throw new Error('Missing #app root container')
}

let idleTimerId: number | null = null
let lastFetchedAtMs = 0
let lastRenderedDayKey = toLocalDateKey(state.now)
let lastModalTriggerSelector: { id: string; start: string } | null = null

function getMinuteKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}:${date.getMinutes()}`
}

let lastMinuteKey = getMinuteKey(state.now)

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
    const cards = appRoot!.querySelectorAll<HTMLButtonElement>(
      '.event-card[data-event-id][data-event-start]',
    )
    for (const card of cards) {
      if (card.dataset.eventId === trigger.id && card.dataset.eventStart === trigger.start) {
        card.focus()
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

function scheduleIdleReset(): void {
  if (idleTimerId !== null) {
    window.clearTimeout(idleTimerId)
    idleTimerId = null
  }

  const isAwayFromHome =
    state.weekOffset !== 0 || state.ownerFilterKey !== null || state.selectedEvent !== null

  if (!isAwayFromHome) return

  idleTimerId = window.setTimeout(() => {
    state.weekOffset = 0
    state.ownerFilterKey = null
    state.selectedEvent = null
    lastModalTriggerSelector = null
    state.now = new Date()
    render()
  }, IDLE_RESET_MS)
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

function renderEventCard(ev: CalendarEvent, day: Date): string {
  const ownerLabel = getOwnerDisplayName(ev)
  const theme = getColorForOwner(ownerLabel)
  const timeLabel = formatEventTimeLabel(ev, day)

  return `
    <button
      type="button"
      class="event-card"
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
      <div class="event-top-line">
        <span class="event-time">${escapeHtml(timeLabel)}</span>
        <span class="event-owner-chip">
          <span class="event-owner-chip-dot"></span>
          ${escapeHtml(ownerLabel)}
        </span>
      </div>
      <div class="event-title-line">
        <span class="event-title">${escapeHtml(ev.title)}</span>
        ${ev.location ? `<span class="event-location">📍 ${escapeHtml(ev.location)}</span>` : ''}
      </div>
    </button>
  `
}

function renderDayRow(day: Date, index: number): string {
  const isToday = isSameLocalDay(day, state.now)
  const isPast = !isToday && isPastLocalDay(day, state.now)
  const dayEvents = getEventsForDay(state.events, day, state.ownerFilterKey)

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
      data-day="${toLocalDateKey(day)}"
    >
      <div class="day-badge-col">
        <span class="day-dow">${escapeHtml(formatDayShortName(day))}</span>
        <div class="day-num-line">
          <span class="day-num">${day.getDate()}</span>
          ${showMonth ? `<span class="day-month">${escapeHtml(formatDayMonthShort(day))}</span>` : ''}
        </div>
        ${isToday ? '<span class="today-tag">Today</span>' : ''}
      </div>
      <div class="day-events-col">
        ${
          dayEvents.length === 0
            ? `<span class="day-empty-label">${
                state.isSyncing && state.events.length === 0
                  ? 'Loading schedule…'
                  : 'No events scheduled'
              }</span>`
            : `<div class="events-grid ${dayEvents.length === 1 ? 'count-1' : 'count-multi'}">
                ${dayEvents.map((ev) => renderEventCard(ev, day)).join('')}
              </div>`
        }
      </div>
    </section>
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

function renderModal(): string {
  const ev = state.selectedEvent
  if (!ev) return ''

  const ownerLabel = getOwnerDisplayName(ev)
  const theme = getColorForOwner(ownerLabel)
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
  const monday = getMondayOfWeek(state.now, state.weekOffset)
  const weekDays = getWeekDays(monday)
  const weekEvents = getEventsForWeek(state.events, weekDays)
  const owners = collectOwners(state.events, weekEvents)
  const { range, subtitle } = formatWeekRange(weekDays)
  const weekEyebrow = formatWeekOffsetLabel(state.weekOffset)
  const clock = formatClock(state.now)
  const syncText = computeSyncLabel()
  const isColdStartError =
    Boolean(state.syncError) &&
    state.updatedAt === null &&
    state.events.length === 0 &&
    !state.isSyncing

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

        <nav class="week-nav" aria-label="Week Navigation">
          ${
            state.weekOffset !== 0
              ? `<button type="button" class="today-jump-btn" data-action="week-today">
                  Today
                </button>`
              : ''
          }
          <div class="week-stepper">
            <button
              type="button"
              class="nav-arrow-btn"
              data-action="week-prev"
              aria-label="Previous week"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="15 18 9 12 15 6"></polyline>
              </svg>
            </button>
            <div class="week-title-box">
              <span class="week-eyebrow">${escapeHtml(`${weekEyebrow} · ${subtitle}`)}</span>
              <span class="week-range-text">${escapeHtml(range)}</span>
            </div>
            <button
              type="button"
              class="nav-arrow-btn"
              data-action="week-next"
              aria-label="Next week"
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
            style="--pill-accent: #1D1A16; --pill-bg: #1D1A16; --pill-ink: #FFFFFF"
          >
            <span>Everyone</span>
            <span class="owner-count">${weekEvents.length}</span>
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
        <span class="swipe-hint">Swipe ◀ ▶ to change week</span>
      </div>
    </header>

    <main class="week-stack" id="week-touch-surface">
      ${
        isColdStartError
          ? renderColdStartError(state.syncError!)
          : weekDays.map((day, idx) => renderDayRow(day, idx)).join('')
      }
    </main>

    ${renderDisneyFooter()}
    ${renderModal()}
  `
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

// Event Delegation for Touch & Click Interactions
appRoot.addEventListener('click', (e) => {
  const target = e.target as HTMLElement | null
  if (!target) return

  // Close modal when clicking backdrop or close button
  const actionEl = target.closest<HTMLElement>('[data-action]')
  if (actionEl) {
    const action = actionEl.dataset.action
    if (action === 'close-modal') {
      if (target === actionEl || actionEl.classList.contains('modal-close-btn')) {
        closeEventModal()
      }
      return
    }
    if (action === 'week-prev') {
      state.weekOffset -= 1
      scheduleIdleReset()
      render()
      return
    }
    if (action === 'week-next') {
      state.weekOffset += 1
      scheduleIdleReset()
      render()
      return
    }
    if (action === 'week-today') {
      state.weekOffset = 0
      scheduleIdleReset()
      render()
      return
    }
    if (action === 'refresh') {
      void refreshCalendar()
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

  // Event card tap -> open detail modal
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

// Horizontal Touch Swipe Navigation across the 7-day stack
let touchStartX = 0
let touchStartY = 0
let touchTracking = false

appRoot.addEventListener(
  'touchstart',
  (e) => {
    if (state.selectedEvent || e.touches.length !== 1) {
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

    // Require intentional horizontal swipe (>= 70px and dominant over vertical scroll)
    if (Math.abs(dx) >= 70 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      state.weekOffset += dx < 0 ? 1 : -1
      scheduleIdleReset()
      render()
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

  if (e.key === 'ArrowLeft') {
    state.weekOffset -= 1
    scheduleIdleReset()
    render()
  } else if (e.key === 'ArrowRight') {
    state.weekOffset += 1
    scheduleIdleReset()
    render()
  }
})

// Live Clock & Midnight Rollover Check (targeted DOM update avoids wiping #app every minute)
window.setInterval(() => {
  const now = new Date()
  const minuteKey = getMinuteKey(now)
  if (minuteKey !== lastMinuteKey) {
    lastMinuteKey = minuteKey
    state.now = now
    if (toLocalDateKey(now) !== lastRenderedDayKey) {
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
  }
}, CLOCK_TICK_MS)

// 15-Minute Auto-Refresh + Reconnect Recovery for Fully Kiosk Browser
window.setInterval(() => {
  void refreshCalendar()
}, REFRESH_INTERVAL_MS)

window.addEventListener('online', () => {
  void refreshCalendar()
})

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - lastFetchedAtMs > 5 * 60 * 1000) {
    state.now = new Date()
    void refreshCalendar()
  }
})

// Initial boot: render cached schedule immediately, then fetch live data
render()
void refreshCalendar()
