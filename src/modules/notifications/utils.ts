import type {Schema} from '@amplify/data/resource'
import type {NotificationTarget} from './declarations'
import {findDeclaration} from './registry'

export type NotificationRecord = Schema['Notification']['type']

/** A notification as the lists show it: the sentence, where it goes, who handled it. */
export interface NotificationView {
  /** i18n key of the sentence; the params are its placeholders. */
  messageKey: string
  params: Record<string, string | number | boolean>
  /** Router path, or null when the target can no longer be opened (unknown type). */
  link: string | null
  category: 'outcome' | 'staff' | 'engagement' | null
}

/** Unread = not read yet and not handled by a colleague (handled staff rows count as read). */
export function isUnread(notification: Pick<NotificationRecord, 'readAt' | 'handledAt'>): boolean {
  return !notification.readAt && !notification.handledAt
}

export function unreadCount(notifications: readonly Pick<NotificationRecord, 'readAt' | 'handledAt'>[]): number {
  return notifications.reduce((count, notification) => count + (isUnread(notification) ? 1 : 0), 0)
}

/** Words fetched when a notification is shown (not stored in it): the page's title and the first words of comments. */
export interface NotificationDetails {
  /** Who did it (a username or nickname), for sentences that name them. */
  name?: string
  /** Their user id: the row shows their avatar. */
  actorId?: string
  title?: string
  excerpt?: string
  replyTo?: string
}

/** `params` is AWSJSON: a JSON string (or already an object). Anything else is no params. */
export function parseNotificationParams(value: unknown): Record<string, string | number | boolean> {
  let parsed: unknown = value
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value)
    } catch {
      return {}
    }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
  const params: Record<string, string | number | boolean> = {}
  for (const [name, entry] of Object.entries(parsed)) {
    if (typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean') params[name] = entry
  }
  return params
}

/**
 * What to show for a row. The text is rendered from the type + params in the reader's language (no snapshot is stored);
 * a type this build does not know (a newer deploy, a removed type) falls back to generic wording and no link.
 * The sentence of a type lives at `notifications.types.<module>.<type>.text`; with a `decision`/`outcome`/`where`/`role` param (or `first` for a count of 1, or a target kind the type lists) the
 * more specific `<type>.<value>` key is used when present. A `reason` code is replaced by its words
 * (`notifications.reasons.<code>`), a `field` code by `notifications.fields.<code>`. `details` are words the app fetched for the row (see `NotificationDetails`).
 */
export function describeNotification(
  notification: Pick<NotificationRecord, 'module' | 'type' | 'targetKind' | 'targetId' | 'params'>,
  i18n: { te: (key: string) => boolean; t: (key: string) => string },
  details?: NotificationDetails,
): NotificationView {
  const declaration = findDeclaration(notification.module, notification.type)
  const rawParams = parseNotificationParams(notification.params)
  // The fetched words fill the sentence's placeholders; the link is built from what was stored.
  const params: Record<string, string | number | boolean> = {...rawParams}
  const {actorId: _actorId, ...words} = details ?? {}
  for (const [name, value] of Object.entries(words)) if (value) params[name] = value
  // A comment sentence names who wrote it; until that is known (or when nobody can be named) it says "Someone".
  if (typeof params.where === 'string' && !params.name) params.name = i18n.t('notifications.someone')
  if (typeof params.reason === 'string' && i18n.te(`notifications.reasons.${params.reason}`)) {
    params.reason = i18n.t(`notifications.reasons.${params.reason}`)
  }
  // A store field code ("priceRange") is replaced by its words ("price range").
  if (typeof params.field === 'string' && i18n.te(`notifications.fields.${params.field}`)) {
    params.field = i18n.t(`notifications.fields.${params.field}`)
  }
  if (!declaration) {
    return {messageKey: 'notifications.unknownType', params, link: null, category: null}
  }
  const base = `notifications.types.${notification.module}.${notification.type}`
  // The most specific sentence that exists: one that quotes the answered comment, one that names the page, then the
  // plain per-kind, per-role, per-decision ones, then the type's `text`.
  const where = typeof params.where === 'string' ? params.where : undefined
  const candidates = [
    where && params.title && params.excerpt && params.replyTo ? `${where}Quoted` : undefined,
    where && params.title && params.excerpt ? `${where}Titled` : undefined,
    params.decision, params.outcome, where, params.role,
    params.count === 1 ? 'first' : undefined,
    // Two flows may share one type (the stores' branch reports and store reports are both `reportFiled`): a kind the
    // type lists in `targetKinds` picks the sentence of the flow that is not the default.
    declaration.targetKinds?.includes(notification.targetKind) ? notification.targetKind : undefined,
  ].filter((value): value is string => typeof value === 'string')
  const variant = candidates.find((candidate) => i18n.te(`${base}.${candidate}`))
  const target: NotificationTarget = {kind: notification.targetKind, id: notification.targetId}
  return {
    messageKey: variant ? `${base}.${variant}` : `${base}.text`,
    params,
    link: declaration.link(target, rawParams),
    category: declaration.category,
  }
}

/** Newest first. */
export function bySentAtDescending(a: Pick<NotificationRecord, 'sentAt'>, b: Pick<NotificationRecord, 'sentAt'>): number {
  return a.sentAt < b.sentAt ? 1 : a.sentAt > b.sentAt ? -1 : 0
}
