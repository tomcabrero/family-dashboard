import { describe, expect, it } from 'vitest'
import {
  eventOccursOnDay,
  formatDayViewHeader,
  formatEventTimeLabel,
  formatSyncStatus,
  formatWeekRange,
  getDisneylandCountdown,
  getEventsForDay,
  getMonthCalendarGrid,
  getWeekDays,
  getWeekOffsetForDate,
  parseEventDate,
} from '../dateUtils.ts'
import type { CalendarEvent } from '../types.ts'

function localDay(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day, 0, 0, 0, 0)
}

function localDateTime(year: number, month: number, day: number, hour: number, minute = 0): Date {
  return new Date(year, month - 1, day, hour, minute, 0, 0)
}

function localIso(year: number, month: number, day: number, hour: number, minute = 0): string {
  return localDateTime(year, month, day, hour, minute).toISOString()
}

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'evt-1',
    title: 'Sample Event',
    start: '2026-12-29',
    end: '2026-12-30',
    allDay: true,
    location: '',
    description: '',
    scope: 'family',
    owner: 'Family',
    ...overrides,
  }
}

describe('parseEventDate', () => {
  it('parses YYYY-MM-DD as local midnight', () => {
    const parsed = parseEventDate('2026-12-29')
    expect(parsed.getFullYear()).toBe(2026)
    expect(parsed.getMonth()).toBe(11)
    expect(parsed.getDate()).toBe(29)
    expect(parsed.getHours()).toBe(0)
    expect(parsed.getMinutes()).toBe(0)
  })

  it('parses UTC-offset ISO strings accurately', () => {
    const parsed = parseEventDate('2026-12-30T01:30:00Z')
    expect(parsed.getTime()).toBe(Date.UTC(2026, 11, 30, 1, 30, 0))
  })
})

describe('eventOccursOnDay & formatEventTimeLabel', () => {
  it('treats all-day end date as exclusive midnight', () => {
    const single = makeEvent({ allDay: true, start: '2026-12-29', end: '2026-12-30' })
    expect(eventOccursOnDay(single, localDay(2026, 12, 28))).toBe(false)
    expect(eventOccursOnDay(single, localDay(2026, 12, 29))).toBe(true)
    expect(eventOccursOnDay(single, localDay(2026, 12, 30))).toBe(false)
    expect(formatEventTimeLabel(single, localDay(2026, 12, 29))).toBe('All day')
  })

  it('formats multi-day all-day events with Day X/Y labels', () => {
    const multi = makeEvent({ allDay: true, start: '2026-12-29', end: '2027-01-01' })
    expect(eventOccursOnDay(multi, localDay(2026, 12, 29))).toBe(true)
    expect(eventOccursOnDay(multi, localDay(2026, 12, 30))).toBe(true)
    expect(eventOccursOnDay(multi, localDay(2026, 12, 31))).toBe(true)
    expect(eventOccursOnDay(multi, localDay(2027, 1, 1))).toBe(false)

    expect(formatEventTimeLabel(multi, localDay(2026, 12, 29))).toBe('All day · Day 1/3')
    expect(formatEventTimeLabel(multi, localDay(2026, 12, 30))).toBe('All day · Day 2/3')
    expect(formatEventTimeLabel(multi, localDay(2026, 12, 31))).toBe('All day · Day 3/3')
    expect(formatEventTimeLabel(multi)).toBe('All day')
  })

  it('keeps timed events ending before 4:00 AM next day on start day only', () => {
    const lateNight = makeEvent({
      allDay: false,
      start: localIso(2026, 12, 29, 22, 0),
      end: localIso(2026, 12, 30, 2, 0),
    })

    expect(eventOccursOnDay(lateNight, localDay(2026, 12, 29))).toBe(true)
    expect(eventOccursOnDay(lateNight, localDay(2026, 12, 30))).toBe(false)
    expect(formatEventTimeLabel(lateNight, localDay(2026, 12, 29))).toBe('10 PM–2 AM')
  })

  it('keeps timed events ending at exactly 4:00 AM next day on start day only', () => {
    const cutoffExact = makeEvent({
      allDay: false,
      start: localIso(2026, 12, 29, 22, 0),
      end: localIso(2026, 12, 30, 4, 0),
    })

    expect(eventOccursOnDay(cutoffExact, localDay(2026, 12, 29))).toBe(true)
    expect(eventOccursOnDay(cutoffExact, localDay(2026, 12, 30))).toBe(false)
    expect(formatEventTimeLabel(cutoffExact, localDay(2026, 12, 29))).toBe('10 PM–4 AM')
  })

  it('spans timed events ending after 4:00 AM next day across overlapped days', () => {
    const pastCutoff = makeEvent({
      allDay: false,
      start: localIso(2026, 12, 29, 22, 0),
      end: localIso(2026, 12, 30, 4, 30),
    })

    expect(eventOccursOnDay(pastCutoff, localDay(2026, 12, 29))).toBe(true)
    expect(eventOccursOnDay(pastCutoff, localDay(2026, 12, 30))).toBe(true)
    expect(formatEventTimeLabel(pastCutoff, localDay(2026, 12, 29))).toBe('From 10 PM')
    expect(formatEventTimeLabel(pastCutoff, localDay(2026, 12, 30))).toBe('Until 4:30 AM')
    expect(formatEventTimeLabel(pastCutoff)).toBe('10 PM–4:30 AM')
  })

  it('spans overnight sleepovers and multi-day timed trips with contextual labels', () => {
    const sleepover = makeEvent({
      allDay: false,
      start: localIso(2026, 12, 29, 18, 0),
      end: localIso(2026, 12, 30, 10, 0),
    })
    expect(eventOccursOnDay(sleepover, localDay(2026, 12, 29))).toBe(true)
    expect(eventOccursOnDay(sleepover, localDay(2026, 12, 30))).toBe(true)
    expect(formatEventTimeLabel(sleepover, localDay(2026, 12, 29))).toBe('From 6 PM')
    expect(formatEventTimeLabel(sleepover, localDay(2026, 12, 30))).toBe('Until 10 AM')

    const trip = makeEvent({
      allDay: false,
      start: localIso(2026, 12, 29, 9, 0),
      end: localIso(2026, 12, 31, 17, 0),
    })
    expect(eventOccursOnDay(trip, localDay(2026, 12, 29))).toBe(true)
    expect(eventOccursOnDay(trip, localDay(2026, 12, 30))).toBe(true)
    expect(eventOccursOnDay(trip, localDay(2026, 12, 31))).toBe(true)
    expect(formatEventTimeLabel(trip, localDay(2026, 12, 29))).toBe('From 9 AM')
    expect(formatEventTimeLabel(trip, localDay(2026, 12, 30))).toBe('All day (cont.)')
    expect(formatEventTimeLabel(trip, localDay(2026, 12, 31))).toBe('Until 5 PM')
    expect(formatEventTimeLabel(trip)).toBe('9 AM–5 PM')
  })
})

describe('getEventsForDay', () => {
  it('filters blank-owner individual events under the unassigned key', () => {
    const events = [
      makeEvent({ id: 'ind-blank', scope: 'individual', owner: '' }),
      makeEvent({ id: 'fam-blank', scope: 'family', owner: '' }),
      makeEvent({ id: 'maya', scope: 'individual', owner: 'Maya' }),
    ]

    const unassigned = getEventsForDay(events, localDay(2026, 12, 29), 'unassigned')
    expect(unassigned.map((ev) => ev.id)).toEqual(['ind-blank'])

    const family = getEventsForDay(events, localDay(2026, 12, 29), 'family')
    expect(family.map((ev) => ev.id)).toEqual(['fam-blank'])
  })
})

describe('formatWeekRange', () => {
  it('returns cross-year subtitle when week spans December and January', () => {
    const week = getWeekDays(localDay(2026, 12, 28))
    const { range, subtitle } = formatWeekRange(week)

    expect(range).toBe('Dec 28 – Jan 3')
    expect(subtitle).toBe('2026 – 2027')
  })

  it('returns single-year subtitle for normal weeks', () => {
    const week = getWeekDays(localDay(2027, 1, 4))
    const { range, subtitle } = formatWeekRange(week)

    expect(range).toBe('Jan 4 – 10')
    expect(subtitle).toBe('2027')
  })
})

describe('formatSyncStatus', () => {
  it('handles null and invalid timestamps', () => {
    expect(formatSyncStatus(null)).toBe('Not synced yet')
    expect(formatSyncStatus('not-a-date')).toBe('Synced')
  })

  it('formats same-day, yesterday same-year, and previous-year timestamps', () => {
    const now = localDateTime(2027, 1, 2, 16, 0)
    const sameDay = localDateTime(2027, 1, 2, 15, 15).toISOString()
    const yesterdaySameYear = localDateTime(2027, 1, 1, 15, 15).toISOString()
    const lastYear = localDateTime(2026, 12, 29, 15, 15).toISOString()

    expect(formatSyncStatus(sameDay, now)).toBe('Updated 3:15 PM')
    expect(formatSyncStatus(yesterdaySameYear, now)).toBe('Updated Jan 1, 3:15 PM')
    expect(formatSyncStatus(lastYear, now)).toBe('Updated Dec 29, 2026, 3:15 PM')
  })
})

describe('getDisneylandCountdown', () => {
  it('computes calendar days accurately leading up to and past March 4, 2027', () => {
    const dec29 = getDisneylandCountdown(localDateTime(2026, 12, 29, 10, 0))
    expect(dec29.calendarDays).toBe(65)
    expect(dec29.isTripDay).toBe(false)
    expect(dec29.targetDateLabel).toContain('2027')

    const jan1 = getDisneylandCountdown(localDateTime(2027, 1, 1, 8, 0))
    expect(jan1.calendarDays).toBe(62)
    expect(jan1.isTripDay).toBe(false)

    const mar3Evening = getDisneylandCountdown(localDateTime(2027, 3, 3, 22, 30))
    expect(mar3Evening.calendarDays).toBe(1)
    expect(mar3Evening.isTripDay).toBe(false)

    const mar4 = getDisneylandCountdown(localDateTime(2027, 3, 4, 9, 0))
    expect(mar4.calendarDays).toBe(0)
    expect(mar4.isTripDay).toBe(true)
    expect(mar4.progressPercent).toBe(100)

    const mar5 = getDisneylandCountdown(localDateTime(2027, 3, 5, 9, 0))
    expect(mar5.isTripDay).toBe(false)
    expect(mar5.targetDateLabel).toContain('2028')
    expect(mar5.calendarDays).toBe(365) // 2028 is a leap year
  })
})

describe('getWeekOffsetForDate', () => {
  it('computes signed week offsets anchored on Monday', () => {
    const now = localDay(2026, 12, 30) // Wednesday (week starts Mon Dec 28)

    expect(getWeekOffsetForDate(localDay(2026, 12, 28), now)).toBe(0)
    expect(getWeekOffsetForDate(localDay(2027, 1, 3), now)).toBe(0) // Sunday of same week
    expect(getWeekOffsetForDate(localDay(2027, 1, 4), now)).toBe(1) // Next Monday
    expect(getWeekOffsetForDate(localDay(2026, 12, 27), now)).toBe(-1) // Previous Sunday
    expect(getWeekOffsetForDate(localDay(2027, 3, 4), now)).toBe(9)
  })
})

describe('formatDayViewHeader', () => {
  it('uses Today, Tomorrow, Yesterday, and weekday eyebrow labels', () => {
    const now = localDay(2026, 12, 30) // Wednesday

    expect(formatDayViewHeader(localDay(2026, 12, 30), now)).toEqual({
      eyebrow: 'Today',
      title: 'Wed, Dec 30',
      subtitle: '2026',
      fullDate: 'Wednesday, December 30, 2026',
    })

    expect(formatDayViewHeader(localDay(2026, 12, 31), now)).toEqual({
      eyebrow: 'Tomorrow',
      title: 'Thu, Dec 31',
      subtitle: '2026',
      fullDate: 'Thursday, December 31, 2026',
    })

    expect(formatDayViewHeader(localDay(2026, 12, 29), now)).toEqual({
      eyebrow: 'Yesterday',
      title: 'Tue, Dec 29',
      subtitle: '2026',
      fullDate: 'Tuesday, December 29, 2026',
    })

    expect(formatDayViewHeader(localDay(2027, 1, 7), now)).toEqual({
      eyebrow: 'Thursday',
      title: 'Thu, Jan 7',
      subtitle: '2027',
      fullDate: 'Thursday, January 7, 2027',
    })
  })
})

describe('getMonthCalendarGrid', () => {
  it('builds 42 Monday-start cells spanning adjacent months and marks today', () => {
    const now = localDay(2026, 12, 30)
    const { monthTitle, cells } = getMonthCalendarGrid(2026, 11, now)

    expect(monthTitle).toBe('December 2026')
    expect(cells).toHaveLength(42)

    // Dec 1, 2026 is a Tuesday, so Monday Nov 30 starts the grid
    expect(cells[0].dateKey).toBe('2026-11-30')
    expect(cells[0].dayNumber).toBe(30)
    expect(cells[0].inCurrentMonth).toBe(false)
    expect(cells[0].date.getDay()).toBe(1)

    expect(cells[1].dateKey).toBe('2026-12-01')
    expect(cells[1].inCurrentMonth).toBe(true)

    const todayCell = cells.find((cell) => cell.dateKey === '2026-12-30')
    expect(todayCell?.isToday).toBe(true)
    expect(cells.filter((cell) => cell.isToday)).toHaveLength(1)

    expect(cells[41].dateKey).toBe('2027-01-10')
    expect(cells[41].inCurrentMonth).toBe(false)
  })

  it('marks March 4 as isDisneylandDay for 2027 and later only', () => {
    const now = localDay(2026, 12, 30)
    const march2026 = getMonthCalendarGrid(2026, 2, now)
    expect(march2026.cells.some((cell) => cell.isDisneylandDay)).toBe(false)

    const march2027 = getMonthCalendarGrid(2027, 2, now)
    const disney2027 = march2027.cells.filter((cell) => cell.isDisneylandDay)
    expect(disney2027.map((cell) => cell.dateKey)).toEqual(['2027-03-04'])

    const march2028 = getMonthCalendarGrid(2028, 2, now)
    const disney2028 = march2028.cells.filter((cell) => cell.isDisneylandDay)
    expect(disney2028.map((cell) => cell.dateKey)).toEqual(['2028-03-04'])
  })

  it('handles cross-year monthIndex navigation cleanly', () => {
    const now = localDay(2026, 12, 30)
    const nextJan = getMonthCalendarGrid(2026, 12, now)
    expect(nextJan.monthTitle).toBe('January 2027')
    expect(nextJan.cells.filter((cell) => cell.inCurrentMonth)).toHaveLength(31)

    const prevDec = getMonthCalendarGrid(2027, -1, now)
    expect(prevDec.monthTitle).toBe('December 2026')
    expect(prevDec.cells.filter((cell) => cell.inCurrentMonth)).toHaveLength(31)
  })
})
