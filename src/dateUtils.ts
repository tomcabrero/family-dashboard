import type { CalendarEvent, DisneylandCountdown } from './types.ts'
import { getOwnerDisplayName, normalizeOwnerKey } from './colors.ts'

const MS_PER_DAY = 24 * 60 * 60 * 1000
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export function parseEventDate(value: string): Date {
  const dateOnlyMatch = DATE_ONLY_RE.exec(value.trim())
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1])
    const month = Number(dateOnlyMatch[2]) - 1
    const day = Number(dateOnlyMatch[3])
    return new Date(year, month, day, 0, 0, 0, 0)
  }
  return new Date(value)
}

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0)
}

export function addLocalDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 0, 0, 0, 0)
}

export interface MonthCalendarDayCell {
  date: Date
  dateKey: string
  dayNumber: number
  inCurrentMonth: boolean
  isToday: boolean
  isDisneylandDay: boolean
}

/**
 * Returns Monday at 00:00:00 local time for the week containing `referenceDate`,
 * shifted by `weekOffset` weeks (0 = current week, 1 = next week, -1 = previous week).
 */
export function getMondayOfWeek(referenceDate: Date, weekOffset: number): Date {
  const dayOfWeek = referenceDate.getDay() // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
  return addLocalDays(referenceDate, diffToMonday + weekOffset * 7)
}

export function getWeekOffsetForDate(targetDate: Date, now: Date): number {
  const targetMonday = getMondayOfWeek(targetDate, 0)
  const currentMonday = getMondayOfWeek(now, 0)
  return Math.round((targetMonday.getTime() - currentMonday.getTime()) / (7 * MS_PER_DAY))
}

export function getWeekDays(mondayStart: Date): Date[] {
  return Array.from({ length: 7 }, (_, idx) => addLocalDays(mondayStart, idx))
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function isPastLocalDay(day: Date, now: Date): boolean {
  return startOfLocalDay(day).getTime() < startOfLocalDay(now).getTime()
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function getLateNightCutoff(evStart: Date): Date {
  const startDay = startOfLocalDay(evStart)
  const nextDay = addLocalDays(startDay, 1)
  return new Date(nextDay.getFullYear(), nextDay.getMonth(), nextDay.getDate(), 4, 0, 0, 0)
}

export function eventOccursOnDay(event: CalendarEvent, day: Date): boolean {
  const dayStart = startOfLocalDay(day)
  const dayEnd = addLocalDays(dayStart, 1)

  const evStart = parseEventDate(event.start)
  const rawEnd = event.end ? parseEventDate(event.end) : evStart
  if (Number.isNaN(evStart.getTime())) {
    return false
  }
  const evEnd = Number.isNaN(rawEnd.getTime()) || rawEnd <= evStart ? evStart : rawEnd

  if (event.allDay) {
    if (evEnd.getTime() === evStart.getTime()) {
      return evStart >= dayStart && evStart < dayEnd
    }
    return evStart < dayEnd && evEnd > dayStart
  }

  // Timed events ending at or before 4:00 AM the next morning stay on the start day only
  const lateNightCutoff = getLateNightCutoff(evStart)
  if (evEnd.getTime() <= lateNightCutoff.getTime()) {
    return evStart >= dayStart && evStart < dayEnd
  }

  return evStart < dayEnd && evEnd > dayStart
}

export function getEventsForDay(
  events: readonly CalendarEvent[],
  day: Date,
  ownerFilterKey: string | null = null,
): CalendarEvent[] {
  const matching = events.filter((ev) => {
    if (ownerFilterKey && normalizeOwnerKey(getOwnerDisplayName(ev)) !== ownerFilterKey) {
      return false
    }
    return eventOccursOnDay(ev, day)
  })

  matching.sort((a, b) => {
    if (a.allDay !== b.allDay) {
      return a.allDay ? -1 : 1
    }
    const aStart = parseEventDate(a.start).getTime()
    const bStart = parseEventDate(b.start).getTime()
    if (aStart !== bStart) {
      return aStart - bStart
    }
    const aFamily = normalizeOwnerKey(getOwnerDisplayName(a)) === 'family'
    const bFamily = normalizeOwnerKey(getOwnerDisplayName(b)) === 'family'
    if (aFamily !== bFamily) {
      return aFamily ? -1 : 1
    }
    return a.title.localeCompare(b.title)
  })

  return matching
}

export function getEventsForWeek(
  events: readonly CalendarEvent[],
  weekDays: readonly Date[],
): CalendarEvent[] {
  const seen = new Set<string>()
  const result: CalendarEvent[] = []

  for (const day of weekDays) {
    for (const ev of getEventsForDay(events, day)) {
      const uniqueKey = `${ev.id}::${ev.start}`
      if (!seen.has(uniqueKey)) {
        seen.add(uniqueKey)
        result.push(ev)
      }
    }
  }
  return result
}

const SHORT_MONTH_FMT = new Intl.DateTimeFormat('en-US', { month: 'short' })
const FULL_MONTH_DAY_YEAR_FMT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})
const HEADER_DATE_FMT = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
})
const DAY_NAME_SHORT_FMT = new Intl.DateTimeFormat('en-US', { weekday: 'short' })
const TIME_FMT = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})
const MONTH_DAY_TIME_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})
const MONTH_DAY_YEAR_TIME_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})
const MODAL_DATE_FMT = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
})
const WEEKDAY_LONG_FMT = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
const DAY_TITLE_FMT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
})
const MONTH_YEAR_FMT = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' })

export function formatDayShortName(day: Date): string {
  return DAY_NAME_SHORT_FMT.format(day).toUpperCase()
}

export function formatDayMonthShort(day: Date): string {
  return SHORT_MONTH_FMT.format(day)
}

export function formatDayViewHeader(
  day: Date,
  now: Date,
): { eyebrow: string; title: string; subtitle: string; fullDate: string } {
  let eyebrow: string
  if (isSameLocalDay(day, now)) {
    eyebrow = 'Today'
  } else if (isSameLocalDay(day, addLocalDays(now, 1))) {
    eyebrow = 'Tomorrow'
  } else if (isSameLocalDay(day, addLocalDays(now, -1))) {
    eyebrow = 'Yesterday'
  } else {
    eyebrow = WEEKDAY_LONG_FMT.format(day)
  }

  return {
    eyebrow,
    title: DAY_TITLE_FMT.format(day),
    subtitle: String(day.getFullYear()),
    fullDate: MODAL_DATE_FMT.format(day),
  }
}

export function getMonthCalendarGrid(
  year: number,
  monthIndex: number,
  now: Date,
): { monthTitle: string; cells: MonthCalendarDayCell[] } {
  const firstOfMonth = new Date(year, monthIndex, 1, 0, 0, 0, 0)
  const targetYear = firstOfMonth.getFullYear()
  const targetMonth = firstOfMonth.getMonth()
  const gridStart = getMondayOfWeek(firstOfMonth, 0)

  const cells: MonthCalendarDayCell[] = Array.from({ length: 42 }, (_, idx) => {
    const date = addLocalDays(gridStart, idx)
    return {
      date,
      dateKey: toLocalDateKey(date),
      dayNumber: date.getDate(),
      inCurrentMonth: date.getFullYear() === targetYear && date.getMonth() === targetMonth,
      isToday: isSameLocalDay(date, now),
      isDisneylandDay: date.getMonth() === 2 && date.getDate() === 4 && date.getFullYear() >= 2027,
    }
  })

  return {
    monthTitle: MONTH_YEAR_FMT.format(firstOfMonth),
    cells,
  }
}

export function formatWeekRange(days: readonly Date[]): { range: string; subtitle: string } {
  const first = days[0]
  const last = days[days.length - 1]
  const firstMonth = SHORT_MONTH_FMT.format(first)
  const lastMonth = SHORT_MONTH_FMT.format(last)
  const firstYear = first.getFullYear()
  const lastYear = last.getFullYear()

  let range: string
  if (firstMonth === lastMonth) {
    range = `${firstMonth} ${first.getDate()} – ${last.getDate()}`
  } else {
    range = `${firstMonth} ${first.getDate()} – ${lastMonth} ${last.getDate()}`
  }

  const subtitle = firstYear === lastYear ? `${firstYear}` : `${firstYear} – ${lastYear}`

  return { range, subtitle }
}

export function formatWeekOffsetLabel(weekOffset: number): string {
  if (weekOffset === 0) return 'This Week'
  if (weekOffset === 1) return 'Next Week'
  if (weekOffset === -1) return 'Last Week'
  if (weekOffset > 1) return `In ${weekOffset} Weeks`
  return `${Math.abs(weekOffset)} Weeks Ago`
}

function compactTime(date: Date): { text: string; meridiem: string } {
  const raw = TIME_FMT.format(date) // e.g., "3:30 PM" or "3:00 PM"
  const [timePart = raw, meridiem = ''] = raw.split(/\s+/)
  const shortened = timePart.endsWith(':00') ? timePart.slice(0, -3) : timePart
  return { text: shortened, meridiem }
}

export function formatEventTimeLabel(event: CalendarEvent, day?: Date): string {
  if (event.allDay) {
    const start = parseEventDate(event.start)
    const end = parseEventDate(event.end)
    const spanDays = Math.round((end.getTime() - start.getTime()) / MS_PER_DAY)
    if (day && spanDays > 1) {
      const dayIndex =
        Math.round(
          (startOfLocalDay(day).getTime() - startOfLocalDay(start).getTime()) / MS_PER_DAY,
        ) + 1
      if (dayIndex >= 1 && dayIndex <= spanDays) {
        return `All day · Day ${dayIndex}/${spanDays}`
      }
    }
    return 'All day'
  }

  const start = parseEventDate(event.start)
  const end = event.end ? parseEventDate(event.end) : start
  if (Number.isNaN(start.getTime())) return ''

  const s = compactTime(start)
  if (Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
    return `${s.text} ${s.meridiem}`.trim()
  }

  const e = compactTime(end)
  if (day && end.getTime() > getLateNightCutoff(start).getTime()) {
    if (isSameLocalDay(day, start)) {
      return `From ${s.text} ${s.meridiem}`.trim()
    }
    if (isSameLocalDay(day, end)) {
      return `Until ${e.text} ${e.meridiem}`.trim()
    }
    return 'All day (cont.)'
  }

  if (s.meridiem === e.meridiem) {
    return `${s.text}–${e.text} ${e.meridiem}`.trim()
  }
  return `${s.text} ${s.meridiem}–${e.text} ${e.meridiem}`.trim()
}

export function formatModalEventDateTime(event: CalendarEvent): string {
  const start = parseEventDate(event.start)
  if (Number.isNaN(start.getTime())) return ''
  const datePart = MODAL_DATE_FMT.format(start)
  if (event.allDay) {
    return `${datePart} · All Day`
  }
  return `${datePart} · ${formatEventTimeLabel(event)}`
}

export function formatClock(now: Date): { time: string; meridiem: string; dateText: string } {
  const raw = TIME_FMT.format(now)
  const [time = raw, meridiem = ''] = raw.split(/\s+/)
  return {
    time,
    meridiem,
    dateText: HEADER_DATE_FMT.format(now),
  }
}

export function formatSyncStatus(updatedAtIso: string | null, now: Date = new Date()): string {
  if (!updatedAtIso) return 'Not synced yet'
  const parsed = new Date(updatedAtIso)
  if (Number.isNaN(parsed.getTime())) return 'Synced'
  if (isSameLocalDay(parsed, now)) {
    return `Updated ${TIME_FMT.format(parsed)}`
  }
  if (parsed.getFullYear() === now.getFullYear()) {
    return `Updated ${MONTH_DAY_TIME_FMT.format(parsed)}`
  }
  return `Updated ${MONTH_DAY_YEAR_TIME_FMT.format(parsed)}`
}

/**
 * Computes countdown to the family Disneyland California trip on March 4th.
 * Targets March 4, 2027 (and rolls forward in subsequent years after March 4 passes).
 */
export function getDisneylandCountdown(now: Date): DisneylandCountdown {
  const todayStart = startOfLocalDay(now)
  const candidateYear = Math.max(2027, todayStart.getFullYear())
  let target = new Date(candidateYear, 2, 4, 0, 0, 0, 0) // Month index 2 = March

  if (todayStart.getTime() > target.getTime()) {
    target = new Date(candidateYear + 1, 2, 4, 0, 0, 0, 0)
  }

  const diffMs = target.getTime() - todayStart.getTime()
  const calendarDays = Math.max(0, Math.round(diffMs / MS_PER_DAY))
  const isTripDay = calendarDays === 0 && isSameLocalDay(todayStart, target)
  const weeks = Math.floor(calendarDays / 7)
  const remainingDaysAfterWeeks = calendarDays % 7

  // Progress bar over a 90-day excitement window leading up to March 4
  const countdownWindowDays = 90
  const rawProgress =
    ((countdownWindowDays - Math.min(calendarDays, countdownWindowDays)) / countdownWindowDays) *
    100
  const progressPercent = isTripDay ? 100 : Math.max(8, Math.min(99, Math.round(rawProgress)))

  return {
    calendarDays,
    weeks,
    remainingDaysAfterWeeks,
    isTripDay,
    targetDateLabel: FULL_MONTH_DAY_YEAR_FMT.format(target),
    progressPercent,
  }
}
