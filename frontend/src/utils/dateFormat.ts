/**
 * Shared date formatting helpers for relative ("3 days ago") + absolute
 * ("21 Jul 2026, 14:26") display, used anywhere a created/updated/edited
 * timestamp is shown (Tips, Stores, Comments).
 */

const RELATIVE_UNITS: {unit: Intl.RelativeTimeFormatUnit; ms: number}[] = [
  {unit: 'year', ms: 1000 * 60 * 60 * 24 * 365},
  {unit: 'month', ms: 1000 * 60 * 60 * 24 * 30},
  {unit: 'week', ms: 1000 * 60 * 60 * 24 * 7},
  {unit: 'day', ms: 1000 * 60 * 60 * 24},
  {unit: 'hour', ms: 1000 * 60 * 60},
  {unit: 'minute', ms: 1000 * 60},
]

/** Formats an ISO date string as a relative time, e.g. "3 days ago", "in 2 hours" ("3d ago" with `style: 'narrow'`). */
export function formatRelativeDate(iso: string | null | undefined, locale = 'en', style: Intl.RelativeTimeFormatStyle = 'long'): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''

  const diffMs = date.getTime() - Date.now()
  const rtf = new Intl.RelativeTimeFormat(locale, {numeric: 'auto', style})

  for (const {unit, ms} of RELATIVE_UNITS) {
    if (Math.abs(diffMs) >= ms || unit === 'minute') {
      return rtf.format(Math.round(diffMs / ms), unit)
    }
  }
  return rtf.format(0, 'minute')
}

/** Formats an ISO date string as an absolute, locale-friendly date/time. */
export function formatAbsoluteDate(iso: string | null | undefined, locale = 'en-GB'): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''

  return date.toLocaleString(locale, {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

/**
 * Returns true if a resource has been meaningfully edited after creation.
 * A small tolerance avoids flagging the initial create-then-immediate-sync
 * timestamp skew some backends produce as a false "edited" positive.
 */
export function wasEdited(createdAt: string | null | undefined, updatedAt: string | null | undefined, toleranceMs = 5000): boolean {
  if (!createdAt || !updatedAt) return false
  const created = new Date(createdAt).getTime()
  const updated = new Date(updatedAt).getTime()
  if (Number.isNaN(created) || Number.isNaN(updated)) return false
  return updated - created > toleranceMs
}
