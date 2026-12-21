/**
 * Facts the legal pages (privacy, terms, cookies, about) read through interpolation: change them here, never in the
 * locale files. The pages show them in `{operator}`, `{email}`, `{handle}`, `{instagramUrl}` and `{issuesUrl}`.
 */

export const CONTACT_EMAIL = 'info@cosplayresources.nl'

export const INSTAGRAM_URL = 'https://www.instagram.com/cosplayresources.nl/'

export const INSTAGRAM_HANDLE = 'cosplayresources.nl'

/** Where the footer's "Report a bug" goes when Sentry's own button could not send: the bug form on GitHub. */
export const BUG_REPORT_URL = 'https://github.com/K-4U/cosplayresources/issues/new?template=bug_report.yml'

/** Where "Feature request?" and the About page's `{issuesUrl}` go: GitHub's template chooser (templates live in `.github/ISSUE_TEMPLATE/`). */
export const FEATURE_REQUEST_URL = 'https://github.com/K-4U/cosplayresources/issues/new/choose'

/** Minimum age to have an account (GDPR art. 8 + UAVG art. 5 set 16 for consent-based processing in the Netherlands). */
export const MINIMUM_AGE = 16

// The legal pages print this text as-is, so the square brackets are visible to readers until it is replaced.
export const OPERATOR_NAME = 'Koen Beckers'

/** ISO date (YYYY-MM-DD) of the last change to the legal pages; bump it whenever their wording or facts change. */
export const LAST_UPDATED = '2026-12-21'
