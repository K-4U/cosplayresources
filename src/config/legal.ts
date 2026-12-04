/**
 * Facts the legal pages (privacy, terms, cookies, about) read through interpolation: change them here, never in the
 * locale files. The pages show them in `{operator}`, `{email}`, `{handle}` and `{instagramUrl}`.
 */

export const CONTACT_EMAIL = 'info@cosplayresources.nl'

export const INSTAGRAM_URL = 'https://www.instagram.com/cosplayresources.nl/'

export const INSTAGRAM_HANDLE = 'cosplayresources.nl'

/** Where "Report a bug" goes: GitHub's template chooser (bug templates live in `.github/ISSUE_TEMPLATE/`). */
export const BUG_REPORT_URL = 'https://github.com/K-4U/cosplayresources/issues/new/choose'

/** Where "Feature request?" goes: the same template chooser (a feature template there is picked up on its own). */
export const FEATURE_REQUEST_URL = 'https://github.com/K-4U/cosplayresources/issues/new/choose'

/** Minimum age to have an account (GDPR art. 8 + UAVG art. 5 set 16 for consent-based processing in the Netherlands). */
export const MINIMUM_AGE = 16

// The legal pages print this text as-is, so the square brackets are visible to readers until it is replaced.
export const OPERATOR_NAME = 'Koen Beckers'

/** ISO date (YYYY-MM-DD) of the last change to the legal pages; bump it whenever their wording or facts change. */
export const LAST_UPDATED = '2026-12-04'
