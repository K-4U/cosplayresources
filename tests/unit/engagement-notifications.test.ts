import {describe, expect, it} from 'vitest'
import {featuredRequests, milestoneRequest} from '@/modules/notifications/engagement'
import {FAVOURITE_LADDER, isMilestone, UPVOTE_LADDER} from '@/modules/notifications/milestones'
import {describeNotification} from '@/modules/notifications/utils'

const ladderUpTo = (ladder: typeof UPVOTE_LADDER, max: number) => Array.from({length: max}, (_, i) => i + 1).filter((n) => isMilestone(n, ladder))

describe('milestone ladders', () => {
  it('upvotes: 1, 5, 10, 25, 50, 100, then every 100', () => {
    expect(ladderUpTo(UPVOTE_LADDER, 310)).toEqual([1, 5, 10, 25, 50, 100, 200, 300])
  })

  it('favourites start lower: 1, 3, 5, 10, 25, 50, 100, then every 100', () => {
    expect(ladderUpTo(FAVOURITE_LADDER, 210)).toEqual([1, 3, 5, 10, 25, 50, 100, 200])
  })

  it('is no milestone for zero, negatives, fractions or NaN', () => {
    for (const count of [0, -5, 2.5, Number.NaN]) expect(isMilestone(count, UPVOTE_LADDER)).toBe(false)
  })
})

describe('milestone requests', () => {
  const base = {signal: 'upvote', parent: 'tip', parentId: 't1', owner: 'o', actor: 'v'} as const

  it('names the owner of a tip on a milestone, once per target, signal and count', () => {
    expect(milestoneRequest({...base, count: 10})).toEqual({
      module: 'Tip', type: 'upvoteMilestone', to: 'o', actor: 'v', target: {kind: 'tips', id: 't1'}, params: {count: 10},
      dedupeKey: 'upvote#tip#t1#10',
    })
  })

  it('uses the Store module and the stores route for a store, and its own type for favourites', () => {
    expect(milestoneRequest({...base, signal: 'favourite', parent: 'store', parentId: 's1', count: 3})).toMatchObject({
      module: 'Store', type: 'favouriteMilestone', target: {kind: 'stores', id: 's1'}, dedupeKey: 'favourite#store#s1#3',
    })
  })

  it('says nothing between milestones, without an owner, or to the person who voted', () => {
    expect(milestoneRequest({...base, count: 11})).toBeUndefined()
    expect(milestoneRequest({...base, owner: undefined, count: 10})).toBeUndefined()
    expect(milestoneRequest({...base, owner: 'v', count: 10})).toBeUndefined()
  })
})

describe('featured requests', () => {
  it('tells each credited member once, with their role', () => {
    expect(featuredRequests({entryId: 'f1', cosplayerId: 'c', photographerId: 'p'}).map((r) => [(r as {to: string}).to, r.params])).toEqual([
      ['c', {role: 'cosplayer'}],
      ['p', {role: 'photographer'}],
    ])
  })

  it('sends one notification with role both to someone credited twice', () => {
    const requests = featuredRequests({entryId: 'f1', cosplayerId: 'x', photographerId: 'x'})
    expect(requests).toHaveLength(1)
    expect(requests[0]!.params).toEqual({role: 'both'})
  })

  it('has nobody to tell for a free-text credit', () => {
    expect(featuredRequests({entryId: 'f1'})).toEqual([])
  })

  it('shares one dedupeKey per entry, so switching it off and on again stays silent', () => {
    for (const request of featuredRequests({entryId: 'f9', cosplayerId: 'c', photographerId: 'p'})) expect(request.dedupeKey).toBe('featured#f9')
  })
})

describe('milestone and featured text and links', () => {
  const i18n = {te: () => true, t: (key: string) => key}
  const row = (module: string, type: string, targetKind: string, params: object) => ({
    module, type, targetKind, targetId: 'x1', params: JSON.stringify(params),
  })

  it('opens the tip, the store or the home page', () => {
    expect(describeNotification(row('Tip', 'upvoteMilestone', 'tips', {count: 10}), i18n).link).toBe('/tips/x1')
    expect(describeNotification(row('Store', 'favouriteMilestone', 'stores', {count: 3}), i18n).link).toBe('/stores/x1')
    expect(describeNotification(row('Featured', 'featured', 'featured', {role: 'both'}), i18n).link).toBe('/')
  })

  it('has its own sentence for the first one and for each role', () => {
    expect(describeNotification(row('Tip', 'upvoteMilestone', 'tips', {count: 1}), i18n).messageKey).toBe('notifications.types.Tip.upvoteMilestone.first')
    expect(describeNotification(row('Tip', 'upvoteMilestone', 'tips', {count: 5}), i18n).messageKey).toBe('notifications.types.Tip.upvoteMilestone.text')
    expect(describeNotification(row('Featured', 'featured', 'featured', {role: 'photographer'}), i18n).messageKey).toBe('notifications.types.Featured.featured.photographer')
  })
})
