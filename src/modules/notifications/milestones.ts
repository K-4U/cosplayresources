/**
 * Counts worth a notification ("your tip reached 10 upvotes"). PURE TypeScript: the engagement-notifier Lambda, the
 * e2e mock and the tests share it. Decisions: brainstorms/2026-12-04-notification-system.md (Q27-Q29).
 */

/** The ladder of a count: fixed steps first, then every `every`. */
export interface MilestoneLadder {
  readonly steps: readonly number[]
  readonly every: number
}

/** Upvotes on a tip or store: 1, 5, 10, 25, 50, 100, then every 100. */
export const UPVOTE_LADDER: MilestoneLadder = {steps: [1, 5, 10, 25, 50, 100], every: 100}

/** Favourites are rarer, so the ladder starts lower: 1, 3, 5, 10, 25, 50, 100, then every 100. */
export const FAVOURITE_LADDER: MilestoneLadder = {steps: [1, 3, 5, 10, 25, 50, 100], every: 100}

export function isMilestone(count: number, ladder: MilestoneLadder): boolean {
  if (!Number.isInteger(count) || count < 1) return false
  const last = ladder.steps[ladder.steps.length - 1]
  return count <= last ? ladder.steps.includes(count) : count % ladder.every === 0
}
