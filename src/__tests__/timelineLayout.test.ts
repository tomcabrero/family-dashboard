import { describe, expect, it } from 'vitest'
import {
  DAY_TIMELINE_HOUR_HEIGHT_PX,
  DAY_TIMELINE_MIN_EVENT_HEIGHT_PX,
  buildDayTimelineModel,
  formatDurationBadge,
  getNowIndicatorTopPx,
  getWeekEventVisualSpec,
} from '../timelineLayout.ts'
import type { CalendarEvent } from '../types.ts'

function localDay(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day, 0, 0, 0, 0)
}

function localIso(year: number, month: number, day: number, hour: number, minute = 0): string {
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString()
}

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'evt-1',
    title: 'Sample Event',
    start: localIso(2026, 12, 30, 9, 0),
    end: localIso(2026, 12, 30, 10, 0),
    allDay: false,
    location: '',
    description: '',
    scope: 'family',
    owner: 'Family',
    ...overrides,
  }
}

describe('formatDurationBadge', () => {
  it('formats minutes, whole hours, half hours, and mixed durations', () => {
    expect(formatDurationBadge(30)).toBe('30m')
    expect(formatDurationBadge(45)).toBe('45m')
    expect(formatDurationBadge(60)).toBe('1h')
    expect(formatDurationBadge(90)).toBe('1.5h')
    expect(formatDurationBadge(120)).toBe('2h')
    expect(formatDurationBadge(150)).toBe('2.5h')
    expect(formatDurationBadge(240)).toBe('4h')
    expect(formatDurationBadge(75)).toBe('1h 15m')
    expect(formatDurationBadge(135)).toBe('2h 15m')
  })
})

describe('getWeekEventVisualSpec', () => {
  const day = localDay(2026, 12, 30)

  it('classifies all-day, short, medium, and long timed events', () => {
    const allDay = makeEvent({ allDay: true, start: '2026-12-30', end: '2026-12-31' })
    expect(getWeekEventVisualSpec(allDay, day)).toEqual({
      tier: 'all-day',
      spanFullRow: true,
      durationMinutes: 1440,
      durationBadge: null,
      durationBarPercent: 100,
    })

    const short30 = makeEvent({
      start: localIso(2026, 12, 30, 9, 0),
      end: localIso(2026, 12, 30, 9, 30),
    })
    expect(getWeekEventVisualSpec(short30, day)).toEqual({
      tier: 'short',
      spanFullRow: false,
      durationMinutes: 30,
      durationBadge: '30m',
      durationBarPercent: 14,
    })

    const medium2h = makeEvent({
      start: localIso(2026, 12, 30, 10, 0),
      end: localIso(2026, 12, 30, 12, 0),
    })
    expect(getWeekEventVisualSpec(medium2h, day)).toEqual({
      tier: 'medium',
      spanFullRow: false,
      durationMinutes: 120,
      durationBadge: '2h',
      durationBarPercent: 33,
    })

    const long4h = makeEvent({
      start: localIso(2026, 12, 30, 13, 0),
      end: localIso(2026, 12, 30, 17, 0),
    })
    expect(getWeekEventVisualSpec(long4h, day)).toEqual({
      tier: 'long',
      spanFullRow: true,
      durationMinutes: 240,
      durationBadge: '4h',
      durationBarPercent: 67,
    })
  })

  it('uses total duration for late-night events ending at or before 4 AM and clamps multi-day events', () => {
    const lateNight = makeEvent({
      start: localIso(2026, 12, 30, 22, 0),
      end: localIso(2026, 12, 31, 2, 0),
    })
    expect(getWeekEventVisualSpec(lateNight, day)).toEqual({
      tier: 'long',
      spanFullRow: true,
      durationMinutes: 240,
      durationBadge: '4h',
      durationBarPercent: 67,
    })

    const overnight = makeEvent({
      start: localIso(2026, 12, 29, 18, 0),
      end: localIso(2026, 12, 30, 10, 0),
    })
    // On Dec 30 it occupies 00:00 -> 10:00 (600m)
    expect(getWeekEventVisualSpec(overnight, day)).toEqual({
      tier: 'long',
      spanFullRow: true,
      durationMinutes: 600,
      durationBadge: '10h',
      durationBarPercent: 100,
    })
  })
})

describe('buildDayTimelineModel', () => {
  const day = localDay(2026, 12, 30)

  it('defaults autoScrollTopPx to 7:00 AM when there are no timed events', () => {
    const allDay = makeEvent({ id: 'ad', allDay: true, start: '2026-12-30', end: '2026-12-31' })
    const model = buildDayTimelineModel([allDay], day)

    expect(model.allDayEvents.map((e) => e.id)).toEqual(['ad'])
    expect(model.timedEvents).toEqual([])
    expect(model.totalHeightPx).toBe(24 * DAY_TIMELINE_HOUR_HEIGHT_PX)
    expect(model.autoScrollTopPx).toBe(7 * DAY_TIMELINE_HOUR_HEIGHT_PX)
  })

  it('positions a single timed event and scrolls 30 minutes before it', () => {
    const meeting = makeEvent({
      id: 'm1',
      start: localIso(2026, 12, 30, 9, 0),
      end: localIso(2026, 12, 30, 10, 30),
    })
    const model = buildDayTimelineModel([meeting], day)

    expect(model.timedEvents).toHaveLength(1)
    expect(model.timedEvents[0]).toMatchObject({
      startMinutes: 9 * 60,
      endMinutes: 10 * 60 + 30,
      durationMinutes: 90,
      durationBadge: '1.5h',
      topPx: 9 * DAY_TIMELINE_HOUR_HEIGHT_PX,
      heightPx: Math.round(1.5 * DAY_TIMELINE_HOUR_HEIGHT_PX),
      columnIndex: 0,
      totalColumns: 1,
      isCompact: false,
    })
    expect(model.autoScrollTopPx).toBe(Math.round(8.5 * DAY_TIMELINE_HOUR_HEIGHT_PX))
  })

  it('clamps very short events to minimum height and marks them compact', () => {
    const quick = makeEvent({
      id: 'q1',
      start: localIso(2026, 12, 30, 8, 0),
      end: localIso(2026, 12, 30, 8, 15),
    })
    const model = buildDayTimelineModel([quick], day)

    expect(model.timedEvents[0].durationMinutes).toBe(15)
    expect(model.timedEvents[0].durationBadge).toBe('15m')
    expect(model.timedEvents[0].heightPx).toBe(DAY_TIMELINE_MIN_EVENT_HEIGHT_PX)
    expect(model.timedEvents[0].isCompact).toBe(true)
  })

  it('assigns side-by-side columns for 2-way and 3-way overlaps and resets for sequential clusters', () => {
    const a = makeEvent({
      id: 'a',
      start: localIso(2026, 12, 30, 9, 0),
      end: localIso(2026, 12, 30, 11, 0),
    })
    const b = makeEvent({
      id: 'b',
      start: localIso(2026, 12, 30, 9, 30),
      end: localIso(2026, 12, 30, 10, 30),
    })
    const twoWay = buildDayTimelineModel([a, b], day)
    expect(twoWay.timedEvents.map((e) => [e.event.id, e.columnIndex, e.totalColumns])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
    ])

    const c = makeEvent({
      id: 'c',
      start: localIso(2026, 12, 30, 10, 0),
      end: localIso(2026, 12, 30, 11, 30),
    })
    const sequential = makeEvent({
      id: 'seq',
      start: localIso(2026, 12, 30, 12, 0),
      end: localIso(2026, 12, 30, 13, 0),
    })
    const model = buildDayTimelineModel([a, b, c, sequential], day)

    const byId = new Map(model.timedEvents.map((item) => [item.event.id, item]))
    expect(byId.get('a')).toMatchObject({ columnIndex: 0, totalColumns: 3 })
    expect(byId.get('b')).toMatchObject({ columnIndex: 1, totalColumns: 3 })
    expect(byId.get('c')).toMatchObject({ columnIndex: 2, totalColumns: 3 })
    expect(byId.get('seq')).toMatchObject({ columnIndex: 0, totalColumns: 1 })
  })

  it('places visually overlapping short events side-by-side based on min-height box', () => {
    const first = makeEvent({
      id: 's1',
      start: localIso(2026, 12, 30, 9, 0),
      end: localIso(2026, 12, 30, 9, 15),
    })
    const second = makeEvent({
      id: 's2',
      start: localIso(2026, 12, 30, 9, 15),
      end: localIso(2026, 12, 30, 9, 30),
    })
    const model = buildDayTimelineModel([first, second], day)

    expect(model.timedEvents.map((e) => [e.event.id, e.columnIndex, e.totalColumns])).toEqual([
      ['s1', 0, 2],
      ['s2', 1, 2],
    ])
  })

  it('clamps late-night 10 PM–2 AM events to 24:00 while preserving full duration badge', () => {
    const lateNight = makeEvent({
      id: 'late',
      start: localIso(2026, 12, 30, 22, 0),
      end: localIso(2026, 12, 31, 2, 0),
    })
    const model = buildDayTimelineModel([lateNight], day)

    expect(model.timedEvents).toHaveLength(1)
    expect(model.timedEvents[0]).toMatchObject({
      startMinutes: 22 * 60,
      endMinutes: 24 * 60,
      durationMinutes: 240,
      durationBadge: '4h',
      topPx: 22 * DAY_TIMELINE_HOUR_HEIGHT_PX,
      heightPx: 2 * DAY_TIMELINE_HOUR_HEIGHT_PX,
    })
  })

  it('moves full-day intermediate multi-day timed events into allDayEvents', () => {
    const multiDay = makeEvent({
      id: 'trip',
      start: localIso(2026, 12, 29, 9, 0),
      end: localIso(2026, 12, 31, 17, 0),
    })
    const model = buildDayTimelineModel([multiDay], day)

    expect(model.allDayEvents.map((e) => e.id)).toEqual(['trip'])
    expect(model.timedEvents).toEqual([])
    expect(model.autoScrollTopPx).toBe(7 * DAY_TIMELINE_HOUR_HEIGHT_PX)
  })
})

describe('getNowIndicatorTopPx', () => {
  it('computes vertical position from hours and minutes', () => {
    const now = new Date(2026, 11, 30, 14, 30, 0, 0)
    expect(getNowIndicatorTopPx(now)).toBe(Math.round(14.5 * DAY_TIMELINE_HOUR_HEIGHT_PX))
    expect(getNowIndicatorTopPx(now, 80)).toBe(1160)
  })
})
