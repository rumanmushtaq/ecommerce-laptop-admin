/**
 * Business time is Asia/Karachi (UTC+5, no DST). Date-time inputs and labels use it whatever the
 * browser's own zone is, so "ends 10 Dec 23:59" means the same thing to every admin and to the API.
 */

const OFFSET_MS = 5 * 3_600_000

/** ISO instant → "2026-12-10T23:59" for <input type="datetime-local"> (Karachi wall clock). */
export function isoToKarachiInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  return new Date(t + OFFSET_MS).toISOString().slice(0, 16)
}

/** "2026-12-10T23:59" (Karachi wall clock) → "2026-12-10T23:59:00+05:00", or null when empty/invalid. */
export function karachiInputToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null
  const iso = `${value}:00+05:00`
  return Number.isNaN(Date.parse(iso)) ? null : iso
}

const dateTimeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' })
const dateFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric' })

/** "10 Dec 2026, 23:59" in Karachi time. */
export const formatKarachiDateTime = (iso: string) => dateTimeFmt.format(new Date(iso))
/** "10 Dec 2026" in Karachi time. */
export const formatKarachiDate = (iso: string) => dateFmt.format(new Date(iso))

/** The coming Sunday 23:59 Karachi time (what the website counts down to when no end is set). */
export function comingSundayKarachi(now = Date.now()): string {
  const local = new Date(now + OFFSET_MS)
  const day = local.getUTCDay()
  const add = (7 - day) % 7
  const sunday = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + add, 23, 59))
  return new Date(sunday.getTime() - OFFSET_MS).toISOString()
}
