import {describe, expect, it} from 'vitest'
import {soundDue, SOUND_MIN_GAP_MS} from '@/modules/notifications/composables/useNotificationSound'
import {bySentAtDescending, describeNotification, isUnread, parseNotificationParams, unreadCount} from '@/modules/notifications/utils'

const words: Record<string, string> = {
  'notifications.types.Store.suggestionDecided.text': 'x',
  'notifications.types.Store.suggestionDecided.approved': 'x',
  'notifications.reasons.duplicate': 'already listed',
}
const i18n = {te: (key: string) => key in words, t: (key: string) => words[key]}
const row = (extra: object = {}) => ({
  module: 'Store', type: 'suggestionDecided', targetKind: 'store', targetId: 's1', params: '{"decision":"approved"}', ...extra,
})

describe('unread', () => {
  it('a handled or read row is not unread', () => {
    expect(isUnread({readAt: null, handledAt: null})).toBe(true)
    expect(isUnread({readAt: 'x', handledAt: null})).toBe(false)
    expect(isUnread({readAt: null, handledAt: 'x'})).toBe(false)
    expect(unreadCount([{readAt: null, handledAt: null}, {readAt: 'x', handledAt: null}, {readAt: null, handledAt: 'y'}])).toBe(1)
  })
})

describe('parseNotificationParams', () => {
  it('reads AWSJSON strings and objects, ignores everything else', () => {
    expect(parseNotificationParams('{"a":"x","n":2,"b":true,"o":{"no":1},"l":[1]}')).toEqual({a: 'x', n: 2, b: true})
    expect(parseNotificationParams({a: 'x'})).toEqual({a: 'x'})
    for (const bad of ['not json', '[]', '"s"', null, undefined, 5]) expect(parseNotificationParams(bad)).toEqual({})
  })
})

describe('describeNotification', () => {
  it('picks the sentence for the decision and links to the target', () => {
    const view = describeNotification(row() as any, i18n)
    expect(view.messageKey).toBe('notifications.types.Store.suggestionDecided.approved')
    expect(view.link).toBe('/stores/s1')
    expect(view.category).toBe('outcome')
  })

  it('falls back to the type text when there is no sentence for the value', () => {
    const view = describeNotification(row({params: '{"decision":"weird"}'}) as any, i18n)
    expect(view.messageKey).toBe('notifications.types.Store.suggestionDecided.text')
  })

  it('puts the words of a reason code in the params', () => {
    const view = describeNotification(row({params: '{"decision":"rejected","reason":"duplicate"}'}) as any, i18n)
    expect(view.params.reason).toBe('already listed')
  })

  it('degrades gracefully for a type this build does not know: generic text, no link', () => {
    const view = describeNotification(row({type: 'gone'}) as any, i18n)
    expect(view).toMatchObject({messageKey: 'notifications.unknownType', link: null, category: null})
  })
})

describe('ordering and sound', () => {
  it('sorts newest first', () => {
    const rows = [{sentAt: '2026-01-01'}, {sentAt: '2026-03-01'}, {sentAt: '2026-02-01'}]
    expect(rows.sort(bySentAtDescending).map((r) => r.sentAt)).toEqual(['2026-03-01', '2026-02-01', '2026-01-01'])
  })

  it('rings once per burst', () => {
    expect(soundDue(10_000, 0)).toBe(true)
    expect(soundDue(10_000 + SOUND_MIN_GAP_MS - 1, 10_000)).toBe(false)
    expect(soundDue(10_000 + SOUND_MIN_GAP_MS, 10_000)).toBe(true)
  })
})
