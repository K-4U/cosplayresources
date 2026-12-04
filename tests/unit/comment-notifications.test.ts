import {describe, expect, it} from 'vitest'
import {commentNotificationRequests} from '@/modules/comments/notificationRequests'
import commentNotifications from '@/modules/comments/notifications'
import {describeNotification} from '@/modules/notifications/utils'

describe('comment notification requests', () => {
  const base = {id: 'c1', author: 'a', parentField: 'tipId', parentId: 't1'} as const

  it('names the page owner for a plain comment', () => {
    expect(commentNotificationRequests({...base, contentOwner: 'o'})).toEqual([
      {module: 'Comment', type: 'commentOnOwn', to: 'o', actor: 'a', target: {kind: 'tips', id: 't1'}, params: {where: 'tip', commentId: 'c1'}, dedupeKey: 'Comment#c1#commentOnOwn#o'},
    ])
  })

  it('names both for a reply, the answered author first, and one only when they are the same person', () => {
    expect(commentNotificationRequests({...base, contentOwner: 'o', repliedToOwner: 'p'}).map((r) => r.type)).toEqual(['replyToYours', 'commentOnOwn'])
    expect(commentNotificationRequests({...base, contentOwner: 'o', repliedToOwner: 'o'}).map((r) => r.type)).toEqual(['replyToYours'])
  })

  it('carries ids only: the comment, and the comment a reply answers', () => {
    const requests = commentNotificationRequests({...base, contentOwner: 'o', repliedToOwner: 'p', repliedToId: 'p1'})
    expect(requests.map((r) => r.params)).toEqual([
      {where: 'tip', commentId: 'c1', repliedToId: 'p1'},
      {where: 'tip', commentId: 'c1'},
    ])
  })

  it('never names the commenter', () => {
    expect(commentNotificationRequests({...base, contentOwner: 'a', repliedToOwner: 'a'})).toEqual([])
  })
})

describe('comment notification text and links', () => {
  const i18n = {te: () => true, t: (key: string) => key}
  const row = (type: string) => ({
    module: 'Comment', type, targetKind: 'stores', targetId: 's1', params: JSON.stringify({where: 'store', commentId: 'c9'}),
  })

  it('opens the page at the comment', () => {
    expect(describeNotification(row('commentOnOwn'), i18n).link).toBe('/stores/s1#comment-c9')
    expect(describeNotification(row('replyToYours'), i18n).link).toBe('/stores/s1#comment-c9')
  })

  it('picks the sentence for the kind of page', () => {
    expect(describeNotification(row('commentOnOwn'), i18n).messageKey).toBe('notifications.types.Comment.commentOnOwn.store')
  })

  it('uses the fetched words: the sentence that names the page, and the one that quotes the answered comment', () => {
    const named = (type: string, details?: object) => describeNotification(row(type), i18n, details)
    expect(named('commentOnOwn').messageKey).toBe('notifications.types.Comment.commentOnOwn.store')
    expect(named('commentOnOwn', {title: 'Foam Shop', excerpt: 'Nice'}).messageKey).toBe('notifications.types.Comment.commentOnOwn.storeTitled')
    expect(named('replyToYours', {title: 'Foam Shop', excerpt: 'Nice'}).messageKey).toBe('notifications.types.Comment.replyToYours.storeTitled')
    expect(named('replyToYours', {title: 'Foam Shop', excerpt: 'Nice', replyTo: 'Where do I buy'}).messageKey).toBe('notifications.types.Comment.replyToYours.storeQuoted')
  })

  it('hands the fetched words to the sentence as placeholders, without touching the link', () => {
    const view = describeNotification(row('replyToYours'), i18n, {title: 'Foam Shop', excerpt: 'Nice', replyTo: 'Where'})
    expect(view.params).toMatchObject({title: 'Foam Shop', excerpt: 'Nice', replyTo: 'Where', commentId: 'c9'})
    expect(view.link).toBe('/stores/s1#comment-c9')
  })

  it('names who wrote it once known, says "Someone" until then, and keeps the avatar id out of the sentence', () => {
    const view = (details?: object) => describeNotification(row('commentOnOwn'), i18n, details)
    expect(view({title: 'Foam Shop', excerpt: 'Nice'}).params.name).toBe('notifications.someone')
    const named = view({title: 'Foam Shop', excerpt: 'Nice', name: 'Mo', actorId: 'user-1'})
    expect(named.params.name).toBe('Mo')
    expect(named.params).not.toHaveProperty('actorId')
  })

  it('stays plain until both the title and the excerpt have arrived, and when the richer key does not exist', () => {
    expect(describeNotification(row('commentOnOwn'), i18n, {title: 'Foam Shop'}).messageKey).toBe('notifications.types.Comment.commentOnOwn.store')
    const only = {te: (key: string) => key.endsWith('.store'), t: (key: string) => key}
    expect(describeNotification(row('commentOnOwn'), only, {title: 'T', excerpt: 'x'}).messageKey).toBe('notifications.types.Comment.commentOnOwn.store')
  })

  it('declares both types as mutable engagement', () => {
    for (const declaration of Object.values(commentNotifications.types)) {
      expect(declaration.category).toBe('engagement')
      expect(declaration.mutable).toBe(true)
    }
  })
})
