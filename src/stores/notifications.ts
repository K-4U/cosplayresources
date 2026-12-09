import {defineStore} from 'pinia'
import {computed, ref} from 'vue'
import {useData} from '@/composables/useData'
import {fetchProfile} from '@/composables/useProfileCache'
import {useSettings} from '@/composables/useSettings'
import {MODULES, isModuleEnabled} from '@/modules'
import {EXCERPT_MAX, excerptOf, REPLIED_TO_MAX, shorten, TITLE_MAX} from '@/modules/comments/excerpt'
import {playNotificationSound} from '@/modules/notifications/composables/useNotificationSound'
import {NOTIFICATION_SETTINGS, NOTIFICATIONS_MODULE_KEY} from '@/modules/notifications'
import {
  bySentAtDescending,
  describeNotification,
  isUnread,
  type NotificationDetails,
  type NotificationRecord,
  parseNotificationParams,
  unreadCount,
} from '@/modules/notifications/utils'
import i18n from '@/plugins/i18n'
import {captureHandledError} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'

const PAGE_SIZE = 100
const TOAST_MS = 6000

interface Subscription {
  unsubscribe(): void
}

/**
 * The signed-in person's notifications: fetched once, then kept live by AppSync subscriptions scoped to their own rows
 * (the owner rule of the model). Started on sign-in and stopped on sign-out by `App.vue`. Rows are only ever created by
 * the notifications Lambda; here they are read, marked read and deleted.
 */
export const useNotificationStore = defineStore('notifications', () => {
  const toast = useToastStore()
  const settings = useSettings(NOTIFICATIONS_MODULE_KEY, NOTIFICATION_SETTINGS)

  const items = ref<NotificationRecord[]>([])
  const loaded = ref(false)
  /** The first fetch or the subscriptions failed (e.g. the backend has no Notification model yet). */
  const loadFailed = ref(false)

  let userId: string | null = null
  let subscriptions: Subscription[] = []

  /** Rows of a module that is switched off in this environment are neither listed nor counted. */
  const visible = computed(() => items.value
    .filter((item) => {
      const module = MODULES.find(candidate => candidate.key === item.module)
      const targetKind = item.targetKind.toLowerCase()
      const target = MODULES.find(candidate => candidate.slug === targetKind || candidate.key.toLowerCase() === targetKind
        || (candidate.key === 'User' && targetKind === 'profile'))
      return (!module || isModuleEnabled(module.key)) && (!target || isModuleEnabled(target.key))
    })
    .sort(bySentAtDescending))
  const unread = computed(() => unreadCount(visible.value))

  function t(key: string, params?: Record<string, unknown>): string {
    return i18n.global.t(key, params ?? {}) as string
  }

  // -- Words fetched for the sentence ------------------------------------------------------------------------------
  // Comment notifications name the page and quote comments, but store only ids: the words are read when the row is
  // shown, so a title is never stale and a deleted comment shows as deleted. Keys: `Tip:<id>` (title), `Comment:<id>`
  // (markdown; '' = deleted), `CommentOwner:<id>` (author id; '' = none left). Public reads, so the default (API key) auth is enough; `null` = not there any more.
  const words = ref<Record<string, string | null>>({})
  // Who wrote a comment: user id -> the name to show (`null`: that account is gone).
  const people = ref<Record<string, string | null>>({})
  const inFlight = new Map<string, Promise<void>>()

  function wordsNeeded(item: Pick<NotificationRecord, 'module' | 'targetKind' | 'targetId' | 'params'>): string[] {
    if (item.module !== 'Comment') return []
    const params = parseNotificationParams(item.params)
    const page = {stores: 'Store', tips: 'Tip', news: 'NewsItem'}[item.targetKind]
    return [
      page ? `${page}:${item.targetId}` : '',
      typeof params.commentId === 'string' ? `Comment:${params.commentId}` : '',
      typeof params.repliedToId === 'string' ? `Comment:${params.repliedToId}` : '',
    ].filter(Boolean)
  }

  async function fetchWords(key: string): Promise<void> {
    const [model, id] = key.split(':') as [string, string]
    const models = useData().models
    try {
      if (model === 'Comment') {
        const {data} = await models.Comment.get({id}, {selectionSet: ['id', 'content', 'deleted', 'owner']})
        words.value[key] = data ? (data.deleted ? '' : data.content ?? '') : null
        words.value[`CommentOwner:${id}`] = data?.owner ?? ''
      } else if (model === 'Store') {
        const {data} = await models.Store.get({id}, {selectionSet: ['id', 'name']})
        words.value[key] = data?.name ?? null
      } else if (model === 'Tip') {
        const {data} = await models.Tip.get({id}, {selectionSet: ['id', 'title']})
        words.value[key] = data?.title ?? null
      } else {
        const {data} = await models.NewsItem.get({id}, {selectionSet: ['id', 'title']})
        words.value[key] = data?.title ?? null
      }
    } catch {
      // Reported by the data gateway; the row keeps its plain sentence and a later render may try again.
    } finally {
      inFlight.delete(key)
    }
  }

  /** Fetches what the sentence of this row names (once per thing, shared between rows). */
  function ensureDetails(item: NotificationRecord): Promise<void> {
    const pending = wordsNeeded(item)
      .filter((key) => words.value[key] === undefined)
      .map((key) => inFlight.get(key) ?? (inFlight.set(key, fetchWords(key)), inFlight.get(key)!))
    return Promise.all(pending).then(() => namePerson(actorIdOf(item)))
  }

  /** The new comment's author, when the comment is still there (a deleted comment has no author left). */
  function actorIdOf(item: Pick<NotificationRecord, 'module' | 'params'>): string | undefined {
    if (item.module !== 'Comment') return undefined
    const commentId = parseNotificationParams(item.params).commentId
    return (typeof commentId === 'string' && words.value[`CommentOwner:${commentId}`]) || undefined
  }

  async function namePerson(id: string | undefined): Promise<void> {
    if (!id || people.value[id] !== undefined) return
    const profile = await fetchProfile(id)
    if (profile === undefined) return // the lookup failed: stay unnamed ("Someone") and try again next time
    people.value[id] = profile ? profile.nickname || profile.username || null : null
  }

  /** The words fetched so far for a row (nothing until they have arrived). */
  function detailsOf(item: NotificationRecord): NotificationDetails | undefined {
    if (item.module !== 'Comment') return undefined
    const params = parseNotificationParams(item.params)
    const page = {stores: 'Store', tips: 'Tip', news: 'NewsItem'}[item.targetKind]
    const quote = (id: unknown, max: number) => {
      const markdown = typeof id === 'string' ? words.value[`Comment:${id}`] : undefined
      if (markdown === undefined || markdown === null) return undefined
      return markdown === '' ? t('comments.deleted.marker') : excerptOf(markdown, max) || '…'
    }
    const title = page ? words.value[`${page}:${item.targetId}`] : undefined
    const commentId = typeof params.commentId === 'string' ? params.commentId : undefined
    const actorId = actorIdOf(item)
    const gone = commentId !== undefined && words.value[`CommentOwner:${commentId}`] === '' // the comment is deleted
    const person = actorId ? people.value[actorId] : undefined
    return {
      actorId,
      name: gone ? t('comments.deleted.user') : person === null ? t('comments.deleted.user') : person ?? undefined,
      title: title ? shorten(title, TITLE_MAX) : undefined,
      excerpt: quote(params.commentId, EXCERPT_MAX),
      replyTo: quote(params.repliedToId, REPLIED_TO_MAX),
    }
  }

  function sentence(item: NotificationRecord): string {
    const view = describeNotification(item, i18n.global, detailsOf(item))
    return t(view.messageKey, view.params)
  }

  function upsert(item: NotificationRecord) {
    const index = items.value.findIndex(existing => existing.id === item.id)
    if (index === -1) items.value = [item, ...items.value]
    else items.value = items.value.map(existing => (existing.id === item.id ? item : existing))
  }

  /** The toast of one notification: its sentence, and a button that opens it AND marks it read (it has been seen). */
  async function showToastFor(item: NotificationRecord) {
    // The words come from a quick read; a slow or failed one must not hold the toast back (it falls back to plain wording).
    await Promise.race([ensureDetails(item), new Promise<void>((resolve) => setTimeout(resolve, 1500))])
    toast.show({
      text: sentence(item),
      color: 'info',
      icon: 'mdi:bell',
      timeout: TOAST_MS,
      to: describeNotification(item, i18n.global).link ?? '/notifications',
      toLabel: t('notifications.toast.open.label'),
      onOpen: () => void markRead(item),
    })
  }

  function announceArrival(item: NotificationRecord) {
    if (!isUnread(item)) return
    void showToastFor(item)
    if (settings.soundEnabled) playNotificationSound(settings.soundId)
  }

  /** At page load: ONE toast however many are waiting (a single one reads as itself). */
  function announceUnreadAtLoad() {
    const waiting = visible.value.filter(isUnread)
    if (waiting.length === 0) return
    if (waiting.length === 1) {
      void showToastFor(waiting[0])
      return
    }
    toast.show({
      text: t('notifications.toast.summary', {count: waiting.length}),
      color: 'info',
      icon: 'mdi:bell',
      timeout: TOAST_MS,
      to: '/notifications',
      toLabel: t('notifications.toast.open.list'),
    })
  }

  /** Fetch, then listen. Safe to call again for the same person. */
  async function start(id: string) {
    if (userId === id && !loadFailed.value) return
    stop()
    userId = id
    try {
      const client = useData()

      // Subscribe first, then fetch, so nothing that arrives in between is lost (rows merge by id).
      subscriptions = [
        client.models.Notification.onCreate({authMode: 'userPool'}).subscribe({
          next: (item) => {
            if (userId !== id) return
            const known = items.value.some(existing => existing.id === item.id)
            upsert(item)
            if (!known) announceArrival(item)
          },
        }),
        client.models.Notification.onUpdate({authMode: 'userPool'}).subscribe({next: (item) => { if (userId === id) upsert(item) }}),
        client.models.Notification.onDelete({authMode: 'userPool'}).subscribe({
          next: (item) => { if (userId === id) items.value = items.value.filter(existing => existing.id !== item.id) },
        }),
      ]

      const {data, errors} = await client.models.Notification.listNotificationsByOwner(
        {owner: id},
        {sortDirection: 'DESC', limit: PAGE_SIZE, authMode: 'userPool'},
      )
      if (userId !== id) return
      if (errors?.length) throw new Error(errors.map(error => error.message).join('; '))
      for (const item of data ?? []) upsert(item)
      loaded.value = true
      announceUnreadAtLoad()
    } catch (error) {
      // The bell and the page keep working as "nothing yet"; the page offers a retry.
      captureHandledError(error, {context: 'notifications.start'})
      if (userId === id) {
        for (const subscription of subscriptions) subscription.unsubscribe()
        subscriptions = []
        loadFailed.value = true
        loaded.value = true
      }
    }
  }

  /** Try again after a failed start (the page's retry button). */
  async function retry() {
    const id = userId
    if (!id) return
    loadFailed.value = false
    loaded.value = false
    await start(id)
  }

  /** Sign-out (and before a different person starts): unsubscribe and forget everything. */
  function stop() {
    for (const subscription of subscriptions) subscription.unsubscribe()
    subscriptions = []
    userId = null
    items.value = []
    loaded.value = false
    loadFailed.value = false
  }

  async function markRead(item: NotificationRecord) {
    if (item.readAt) return
    const readAt = new Date().toISOString()
    upsert({...item, readAt})
    await useData().models.Notification.update({id: item.id, readAt}, {authMode: 'userPool'})
  }

  async function markAllRead() {
    await Promise.all(visible.value.filter(isUnread).map(markRead))
  }

  async function remove(item: NotificationRecord) {
    items.value = items.value.filter(existing => existing.id !== item.id)
    await useData().models.Notification.delete({id: item.id}, {authMode: 'userPool'})
  }

  async function clearAll() {
    await Promise.all([...visible.value].map(remove))
  }

  return {items: visible, unread, loaded, loadFailed, sentence, ensureDetails, detailsOf, start, retry, stop, markRead, markAllRead, remove, clearAll}
})
