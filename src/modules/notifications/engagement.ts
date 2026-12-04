import {FAVOURITE_LADDER, isMilestone, UPVOTE_LADDER} from './milestones'
import type {NotificationRequest} from './registry'

/**
 * Who hears about upvotes, favourites and being featured. PURE TypeScript: the engagement-notifier Lambda and the e2e
 * mock both call it, so the rules live in one place. Decisions: brainstorms/2026-12-04-notification-system.md (Q25-Q33).
 */

export type MilestoneSignal = 'upvote' | 'favourite'
export type MilestoneParent = 'tip' | 'store'

const ROUTE: Record<MilestoneParent, string> = {tip: 'tips', store: 'stores'}

export interface MilestoneInput {
  signal: MilestoneSignal
  parent: MilestoneParent
  parentId: string
  /** `owner` of the tip or store: the person who is told. */
  owner?: string
  /** The count AFTER the vote or favourite that was just made. */
  count: number
  /** Who voted or favourited: never told about their own action. */
  actor?: string
}

/** A milestone notification when the count is exactly on the signal's ladder (and the owner is someone else), else nothing. */
export function milestoneRequest(input: MilestoneInput): NotificationRequest | undefined {
  const ladder = input.signal === 'upvote' ? UPVOTE_LADDER : FAVOURITE_LADDER
  if (!input.owner || input.owner === input.actor || !isMilestone(input.count, ladder)) return undefined
  const base = {
    to: input.owner,
    actor: input.actor,
    target: {kind: ROUTE[input.parent], id: input.parentId},
    params: {count: input.count},
    // At most once per target, signal and milestone, however often it is requested (a retry, an unvote and revote).
    dedupeKey: `${input.signal}#${input.parent}#${input.parentId}#${input.count}`,
  }
  if (input.parent === 'tip') {
    return {module: 'Tip', type: input.signal === 'upvote' ? 'upvoteMilestone' : 'favouriteMilestone', ...base}
  }
  return {module: 'Store', type: input.signal === 'upvote' ? 'upvoteMilestone' : 'favouriteMilestone', ...base}
}

export interface FeaturedInput {
  entryId: string
  /** `userId` of the cosplayer credit, when that person is a member. */
  cosplayerId?: string
  /** `userId` of the photographer credit, when that person is a member. */
  photographerId?: string
}

/** One notification per credited member; someone credited twice gets one, with `role: 'both'`. */
export function featuredRequests(input: FeaturedInput): NotificationRequest[] {
  const roles = new Map<string, 'cosplayer' | 'photographer' | 'both'>()
  if (input.cosplayerId) roles.set(input.cosplayerId, 'cosplayer')
  if (input.photographerId) roles.set(input.photographerId, roles.has(input.photographerId) ? 'both' : 'photographer')
  return [...roles].map(([to, role]) => ({
    module: 'Featured',
    type: 'featured',
    to,
    target: {kind: 'featured', id: input.entryId},
    params: {role},
    dedupeKey: `featured#${input.entryId}`,
  }))
}
