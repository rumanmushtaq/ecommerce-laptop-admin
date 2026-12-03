/**
 * Business calendar helpers. The store's days and months are Asia/Karachi (UTC+5, no DST), the same
 * calendar the API uses for "today", sales by day, profit months and recurring expenses.
 */
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' })

/** "2026-12-03" for the given instant in Karachi. */
export const karachiDay = (at: Date = new Date()) => dayFmt.format(at)

/** "2026-12" for the given instant in Karachi. */
export const karachiMonth = (at: Date = new Date()) => karachiDay(at).slice(0, 7)

/** Adds whole days to a "YYYY-MM-DD" date (calendar arithmetic, no time zone involved). */
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Adds whole months to "YYYY-MM". */
export function addMonths(month: string, months: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const d = new Date(Date.UTC(y, m - 1 + months, 1))
  return d.toISOString().slice(0, 7)
}

const monthLong = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthShort = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
const monthShortYear = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' })
const dayShort = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const dayLong = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const dayMedium = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

const utc = (dayOrMonth: string) => new Date(`${dayOrMonth.length === 7 ? `${dayOrMonth}-01` : dayOrMonth}T00:00:00Z`)

/** "2026-12" → "December 2026" */
export const formatMonth = (month: string) => monthLong.format(utc(month))
/** "2026-12" → "Dec" */
export const formatMonthShort = (month: string) => monthShort.format(utc(month))
/** "2026-12" → "Dec 26" */
export const formatMonthShortYear = (month: string) => monthShortYear.format(utc(month))
/** "2026-12-03" → "3 Dec" */
export const formatDayShort = (day: string) => dayShort.format(utc(day))
/** "2026-12-03" → "Thu, 3 Dec 2026" */
export const formatDayLong = (day: string) => dayLong.format(utc(day))
/** "2026-12-03" → "3 Dec 2026" (a calendar day: never shifted by the viewer's time zone) */
export const formatDay = (day: string) => dayMedium.format(utc(day.slice(0, 10)))
