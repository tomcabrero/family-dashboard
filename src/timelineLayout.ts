import type { CalendarEvent } from './types.ts'
import { addLocalDays, parseEventDate, startOfLocalDay } from './dateUtils.ts'

export const DAY_TIMELINE_HOUR_HEIGHT_PX = 92
export const DAY_TIMELINE_MIN_EVENT_HEIGHT_PX = 44

export type WeekEventSizeTier = 'all-day' | 'short' | 'medium' | 'long'

export interface WeekEventVisualSpec {
  tier: WeekEventSizeTier
  spanFullRow: boolean
  durationMinutes: number
  durationBadge: string | null
  durationBarPercent: number
}

export interface PositionedTimelineEvent {
  event: CalendarEvent
  startMinutes: number
  endMinutes: number
  durationMinutes: number
  durationBadge: string
  topPx: number
  heightPx: number
  columnIndex: number
  totalColumns: number
  isCompact: boolean
}

export interface DayTimelineModel {
  allDayEvents: CalendarEvent[]
  timedEvents: PositionedTimelineEvent[]
  totalHeightPx: number
  autoScrollTopPx: number
}

const MS_PER_MINUTE = 60 * 1000
const MINUTES_PER_DAY = 24 * 60
const DEFAULT_EMPTY_SCROLL_MINUTES = 7 * 60

function getLateNightCutoff(evStart: Date): Date {
  const nextDay = addLocalDays(startOfLocalDay(evStart), 1)
  return new Date(nextDay.getFullYear(), nextDay.getMonth(), nextDay.getDate(), 4, 0, 0, 0)
}

function parseEventBounds(event: CalendarEvent): { evStart: Date; evEnd: Date } | null {
  const evStart = parseEventDate(event.start)
  if (Number.isNaN(evStart.getTime())) {
    return null
  }
  const rawEnd = event.end ? parseEventDate(event.end) : evStart
  const evEnd = Number.isNaN(rawEnd.getTime()) || rawEnd < evStart ? evStart : rawEnd
  return { evStart, evEnd }
}

export function formatDurationBadge(minutes: number): string {
  if (minutes < 60) {
    return `${minutes}m`
  }
  if (minutes % 60 === 0) {
    return `${minutes / 60}h`
  }
  if (minutes % 30 === 0) {
    return `${(minutes / 60).toFixed(1)}h`
  }
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

export function getWeekEventVisualSpec(event: CalendarEvent, day: Date): WeekEventVisualSpec {
  if (event.allDay) {
    return {
      tier: 'all-day',
      spanFullRow: true,
      durationMinutes: MINUTES_PER_DAY,
      durationBadge: null,
      durationBarPercent: 100,
    }
  }

  const dayStart = startOfLocalDay(day)
  const dayEnd = addLocalDays(dayStart, 1)
  const bounds = parseEventBounds(event)

  let rawMinutes = 30
  if (bounds) {
    const { evStart, evEnd } = bounds
    const crossesLateNightCutoff = evEnd.getTime() > getLateNightCutoff(evStart).getTime()
    if (crossesLateNightCutoff) {
      const clampedStart = Math.max(evStart.getTime(), dayStart.getTime())
      const clampedEnd = Math.min(evEnd.getTime(), dayEnd.getTime())
      rawMinutes = Math.round((clampedEnd - clampedStart) / MS_PER_MINUTE)
    } else {
      rawMinutes = Math.round((evEnd.getTime() - evStart.getTime()) / MS_PER_MINUTE)
    }
  }

  const durationMinutes = Math.max(15, rawMinutes)
  let tier: WeekEventSizeTier
  let spanFullRow: boolean
  if (durationMinutes <= 60) {
    tier = 'short'
    spanFullRow = false
  } else if (durationMinutes < 240) {
    tier = 'medium'
    spanFullRow = false
  } else {
    tier = 'long'
    spanFullRow = true
  }

  return {
    tier,
    spanFullRow,
    durationMinutes,
    durationBadge: formatDurationBadge(durationMinutes),
    durationBarPercent: Math.max(14, Math.min(100, Math.round((durationMinutes / 360) * 100))),
  }
}

interface DraftTimelineEvent {
  positioned: PositionedTimelineEvent
  visualEndPx: number
}

function assignClusterColumns(cluster: DraftTimelineEvent[]): void {
  const columnEndPx: number[] = []
  for (const item of cluster) {
    let assignedCol = -1
    for (let col = 0; col < columnEndPx.length; col += 1) {
      if (columnEndPx[col] <= item.positioned.topPx) {
        assignedCol = col
        break
      }
    }
    if (assignedCol === -1) {
      assignedCol = columnEndPx.length
      columnEndPx.push(item.visualEndPx)
    } else {
      columnEndPx[assignedCol] = item.visualEndPx
    }
    item.positioned.columnIndex = assignedCol
  }

  const totalColumns = columnEndPx.length
  for (const item of cluster) {
    item.positioned.totalColumns = totalColumns
  }
}

export function buildDayTimelineModel(
  eventsForDay: readonly CalendarEvent[],
  day: Date,
  hourHeightPx = DAY_TIMELINE_HOUR_HEIGHT_PX,
): DayTimelineModel {
  const dayStart = startOfLocalDay(day)
  const dayEnd = addLocalDays(dayStart, 1)
  const totalHeightPx = 24 * hourHeightPx

  const allDayEvents: CalendarEvent[] = []
  const drafts: DraftTimelineEvent[] = []

  for (const event of eventsForDay) {
    if (event.allDay) {
      allDayEvents.push(event)
      continue
    }

    const bounds = parseEventBounds(event)
    if (!bounds) {
      allDayEvents.push(event)
      continue
    }

    const { evStart, evEnd } = bounds
    if (evStart <= dayStart && evEnd >= dayEnd) {
      allDayEvents.push(event)
      continue
    }

    const startMinutes = evStart <= dayStart ? 0 : evStart.getHours() * 60 + evStart.getMinutes()
    const endMinutes =
      evEnd >= dayEnd ? MINUTES_PER_DAY : evEnd.getHours() * 60 + evEnd.getMinutes()
    const clampedEnd = Math.max(
      Math.min(MINUTES_PER_DAY, startMinutes + 15),
      Math.min(MINUTES_PER_DAY, endMinutes),
    )

    const isLateNightSameDay =
      evStart >= dayStart &&
      evEnd > dayEnd &&
      evEnd.getTime() <= getLateNightCutoff(evStart).getTime()
    const rawDuration = isLateNightSameDay
      ? Math.round((evEnd.getTime() - evStart.getTime()) / MS_PER_MINUTE)
      : Math.round(
          (Math.min(evEnd.getTime(), dayEnd.getTime()) -
            Math.max(evStart.getTime(), dayStart.getTime())) /
            MS_PER_MINUTE,
        )
    const durationMinutes = Math.max(15, rawDuration)

    const topPx = Math.round((startMinutes / 60) * hourHeightPx)
    const rawHeightPx = Math.round(((clampedEnd - startMinutes) / 60) * hourHeightPx)
    const heightPx = Math.min(
      totalHeightPx - topPx,
      Math.max(DAY_TIMELINE_MIN_EVENT_HEIGHT_PX, rawHeightPx),
    )

    drafts.push({
      positioned: {
        event,
        startMinutes,
        endMinutes: clampedEnd,
        durationMinutes,
        durationBadge: formatDurationBadge(durationMinutes),
        topPx,
        heightPx,
        columnIndex: 0,
        totalColumns: 1,
        isCompact: heightPx < 62,
      },
      visualEndPx: topPx + heightPx,
    })
  }

  drafts.sort((a, b) => {
    if (a.positioned.topPx !== b.positioned.topPx) {
      return a.positioned.topPx - b.positioned.topPx
    }
    if (b.visualEndPx !== a.visualEndPx) {
      return b.visualEndPx - a.visualEndPx
    }
    return a.positioned.event.title.localeCompare(b.positioned.event.title)
  })

  let cluster: DraftTimelineEvent[] = []
  let clusterMaxVisualEndPx = 0

  for (const item of drafts) {
    if (cluster.length > 0 && item.positioned.topPx >= clusterMaxVisualEndPx) {
      assignClusterColumns(cluster)
      cluster = []
      clusterMaxVisualEndPx = 0
    }
    cluster.push(item)
    clusterMaxVisualEndPx = Math.max(clusterMaxVisualEndPx, item.visualEndPx)
  }
  if (cluster.length > 0) {
    assignClusterColumns(cluster)
  }

  const timedEvents = drafts.map((draft) => draft.positioned)
  const targetMinutes =
    timedEvents.length > 0
      ? Math.max(0, timedEvents[0].startMinutes - 30)
      : DEFAULT_EMPTY_SCROLL_MINUTES
  const autoScrollTopPx = Math.round((targetMinutes / 60) * hourHeightPx)

  return {
    allDayEvents,
    timedEvents,
    totalHeightPx,
    autoScrollTopPx,
  }
}

export function getNowIndicatorTopPx(
  now: Date,
  hourHeightPx = DAY_TIMELINE_HOUR_HEIGHT_PX,
): number {
  return Math.round(((now.getHours() * 60 + now.getMinutes()) / 60) * hourHeightPx)
}
