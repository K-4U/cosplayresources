/**
 * Facts the legal pages (privacy, terms, cookies, about) read through interpolation: change them here, never in the
 * locale files. The pages show them in `{operator}`, `{email}`, `{handle}` and `{instagramUrl}`.
 */

export const CONTACT_EMAIL = 'info@cosplayresources.nl'

export const INSTAGRAM_URL = 'https://www.instagram.com/cosplayresources.nl/'

export const INSTAGRAM_HANDLE = 'cosplayresources.nl'

/** Where "Report a bug" goes: GitHub's template chooser (bug templates live in `.github/ISSUE_TEMPLATE/`). */
export const BUG_REPORT_URL = 'https://github.com/K-4U/cosplayresources/issues/new/choose'

// PLACEHOLDER: replace with the operator's real full name (or the name they want to be identified by) before launch.
// The legal pages print this text as-is, so the square brackets are visible to readers until it is replaced.
export const OPERATOR_NAME = '[your full name]'

/** ISO date (YYYY-MM-DD) of the last change to the legal pages; bump it whenever their wording or facts change. */
export const LAST_UPDATED = '2026-12-04'
