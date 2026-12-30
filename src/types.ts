export type EventScope = 'family' | 'individual'

export type CalendarViewMode = 'week' | 'day'

export interface CalendarEvent {
  id: string
  title: string
  start: string
  end: string
  allDay: boolean
  location: string
  description: string
  scope: EventScope
  owner: string
}

export interface CalendarApiResponse {
  updatedAt: string
  events: CalendarEvent[]
}

export interface OwnerColorTheme {
  id: string
  accent: string
  softBg: string
  softBorder: string
  badgeBg: string
  text: string
}

export interface DisneylandCountdown {
  calendarDays: number
  weeks: number
  remainingDaysAfterWeeks: number
  isTripDay: boolean
  targetDateLabel: string
  progressPercent: number
}
