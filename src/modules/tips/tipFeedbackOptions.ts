/**
 * What a tip can be reported for, and why a moderator takes one offline. PURE TypeScript: the `feedback` Lambda's tip adapter,
 * the frontend target (`feedback.ts`) and the e2e mock import this one file, so the three cannot drift (like
 * `src/modules/stores/storeOptions.ts` for stores). The words live under `tips.feedback.*`.
 */

/** Why a tip is reported, in the order they are offered. */
export const TIP_REPORT_REASONS = ['spam', 'wrong', 'dangerous', 'copyright', 'other'] as const
export type TipReportReason = typeof TIP_REPORT_REASONS[number]

/**
 * Why a moderator takes a reported tip offline: the same reasons as the report (the report's own reason is the starting
 * point, the moderator may pick another one). Confirming without one only records the decision (the owner was contacted).
 */
export const TIP_UNPUBLISH_REASONS = TIP_REPORT_REASONS
export type TipUnpublishReason = TipReportReason
