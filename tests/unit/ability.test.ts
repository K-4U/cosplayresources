import {subject} from '@casl/ability'
import {describe, expect, it} from 'vitest'
import {canAccessAdminArea, defineAbilityFor, type Action} from '@/plugins/ability'

/**
 * The INTENDED frontend permission policy (CASL), written out in full so any drift in a module's `groupActions`
 * fails here. Source of truth in code: src/modules/<module>/index.ts -> src/plugins/ability.ts.
 *
 *   guest      read everything; can sign up
 *   user       create tips / stores / comments; edit + delete only their OWN tips, stores, comments, profile;
 *              `report` a store (per module: only modules that registered a feedback target grant it)
 *   moderator  (also a User) create / edit / delete ANY tip, store, news, featured; edit / delete ANY comment (NOT other people's profiles);
 *              the only admin-area sections they reach are Featured (`admin`) and the feedback queue (`review` on Feedback)
 *   admin      everything
 */
type Policy = {
  guest: Action[]
  userOther: Action[]
  userOwn: Action[]
  moderator: Action[]
  admin: Action[]
}
const ALL: Action[] = ['create', 'read', 'update', 'delete', 'admin', 'review', 'report']
const FULL_CONTENT: Action[] = ['create', 'read', 'update', 'delete']

const POLICY: Record<string, Policy> = {
  // `report` is granted per module; whether a person may report their own tip is the target's `canReport` (not CASL).
  Tip: {guest: ['read'], userOther: ['read', 'create', 'report'], userOwn: [...FULL_CONTENT, 'report'], moderator: [...FULL_CONTENT, 'report'], admin: ALL},
  Store: {guest: ['read'], userOther: ['read', 'create', 'report'], userOwn: [...FULL_CONTENT, 'report'], moderator: [...FULL_CONTENT, 'report'], admin: ALL},
  // The generic reports + suggested edits engine: `report` lives on each module, `review` (the queue) here.
  Feedback: {guest: [], userOther: [], userOwn: [], moderator: ['review'], admin: ALL},
  // `report` as for tips: whether a person may report their own comment is the target's `canReport`.
  Comment: {guest: ['read'], userOther: ['read', 'create', 'report'], userOwn: [...FULL_CONTENT, 'report'], moderator: [...FULL_CONTENT, 'report'], admin: ALL},
  // Admin only for now (decided 2026-12-14; may change later).
  News: {guest: ['read'], userOther: ['read'], userOwn: ['read'], moderator: ['read'], admin: ALL},
  Featured: {guest: ['read'], userOther: ['read'], userOwn: ['read'], moderator: [...FULL_CONTENT, 'admin'], admin: ALL},
  // "User" is the profile/account subject. Guests (and everyone) hold `create` because signing up is open.
  User: {guest: ['read', 'create'], userOther: ['read', 'create'], userOwn: FULL_CONTENT, moderator: ['read', 'create'], admin: ALL},
}

const USER_ID = 'user-1'
const OTHER_ID = 'user-2'

const callers = {
  guest: () => defineAbilityFor([], ''),
  user: () => defineAbilityFor(['User'], USER_ID),
  moderator: () => defineAbilityFor(['User', 'Moderator'], 'mod-1'),
  admin: () => defineAbilityFor(['Admin'], 'admin-1'),
}

describe('frontend permission policy (CASL)', () => {
  for (const [name, policy] of Object.entries(POLICY)) {
    describe(name, () => {
      for (const action of ALL) {
        const verdict = (allowed: Action[]) => allowed.includes(action)

        it(`guest ${verdict(policy.guest) ? 'CAN' : 'cannot'} ${action}`, () => {
          expect(callers.guest().can(action, name as never)).toBe(verdict(policy.guest))
        })
        it(`user ${verdict(policy.userOwn) ? 'CAN' : 'cannot'} ${action} their own`, () => {
          expect(callers.user().can(action, subject(name, {owner: USER_ID}) as never)).toBe(verdict(policy.userOwn))
        })
        it(`user ${verdict(policy.userOther) ? 'CAN' : 'cannot'} ${action} someone else's`, () => {
          expect(callers.user().can(action, subject(name, {owner: OTHER_ID}) as never)).toBe(verdict(policy.userOther))
        })
        it(`moderator ${verdict(policy.moderator) ? 'CAN' : 'cannot'} ${action} anyone's`, () => {
          expect(callers.moderator().can(action, subject(name, {owner: OTHER_ID}) as never)).toBe(verdict(policy.moderator))
        })
        it(`admin ${verdict(policy.admin) ? 'CAN' : 'cannot'} ${action} anyone's`, () => {
          expect(callers.admin().can(action, subject(name, {owner: OTHER_ID}) as never)).toBe(verdict(policy.admin))
        })
      }
    })
  }

  it('a signed-in user with no group gets no more than a guest (the User group is what grants writing)', () => {
    const noGroup = defineAbilityFor([], USER_ID)
    for (const name of Object.keys(POLICY)) {
      for (const action of ALL) {
        expect(noGroup.can(action, subject(name, {owner: USER_ID}) as never)).toBe(POLICY[name]!.guest.includes(action))
      }
    }
  })

  describe('admin area', () => {
    it('guests and plain users cannot open it', () => {
      expect(canAccessAdminArea(callers.guest())).toBe(false)
      expect(canAccessAdminArea(callers.user())).toBe(false)
    })
    it('moderators and admins can', () => {
      expect(canAccessAdminArea(callers.moderator())).toBe(true)
      expect(canAccessAdminArea(callers.admin())).toBe(true)
    })
    it('a moderator holds the admin action on Featured only, and the review action on Feedback (the queue)', () => {
      const moderator = callers.moderator()
      const withAdminAction = Object.keys(POLICY).filter((name) => moderator.can('admin', name as never))
      expect(withAdminAction).toEqual(['Featured'])
      expect(moderator.can('review', 'Feedback' as never)).toBe(true)
      expect(moderator.can('review', 'Store' as never)).toBe(false)
      expect(callers.user().can('review', 'Feedback' as never)).toBe(false)
    })
  })
})
