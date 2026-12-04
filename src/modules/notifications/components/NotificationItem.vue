<script lang="ts" setup>
import {computed, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'
import {trackEvent} from '@/plugins/sentry'
import {useNotificationStore} from '@/stores/notifications'
import {describeNotification, isUnread, type NotificationRecord} from '../utils'

/** One notification row, in the bell's dropdown and on the /notifications page. Takes the raw row. */
const props = defineProps<{
  notification: NotificationRecord
  /** Dropdown: no delete button. */
  compact?: boolean
}>()

const i18n = useI18n()
const {t} = i18n
const store = useNotificationStore()

// A comment notification names the page and quotes comments: those words are fetched now (and shown once they arrive).
watch(() => props.notification, (notification) => void store.ensureDetails(notification), {immediate: true})

const details = computed(() => store.detailsOf(props.notification))
const view = computed(() => describeNotification(props.notification, i18n, details.value))
const unread = computed(() => isUnread(props.notification))
const text = computed(() => t(view.value.messageKey, view.value.params))

// Opening it marks it read; a type or target that cannot be opened is a plain row you can still mark read.
function open() {
  trackEvent('notification_opened', {module: props.notification.module, type: props.notification.type})
  void store.markRead(props.notification)
}
</script>

<template>
  <li class="flex items-start gap-1 border-b border-line last:border-b-0">
    <component
        :is="view.link ? 'router-link' : 'button'"
        :to="view.link ?? undefined"
        :type="view.link ? undefined : 'button'"
        class="flex min-w-0 flex-1 items-start gap-3 bg-transparent px-4 py-3 text-left text-inherit no-underline hover:bg-on-surface/[0.04]"
        @click="open"
    >
      <span aria-hidden="true" class="mt-1.5 size-2 shrink-0 rounded-full" :class="unread ? 'bg-primary' : 'bg-transparent'"/>
      <!-- Who did it, when the notification is about a person (a comment). -->
      <UserAvatar v-if="details?.actorId" :size="32" :user-id="details.actorId" class="shrink-0"/>
      <span class="min-w-0 flex-1">
        <span v-if="unread" class="sr-only">{{ t('notifications.unread') }}: </span>
        <span :class="unread ? 'font-bold' : 'text-medium-emphasis'" class="block text-sm">{{ text }}</span>
        <span class="mt-0.5 block text-xs text-medium-emphasis">
          <RelativeDate :date="notification.sentAt" short/>
          <template v-if="notification.handledAt && notification.handledBy">
            · {{ t('notifications.handledBy', {name: notification.handledBy}) }}
          </template>
        </span>
      </span>
    </component>
    <v-btn
        v-if="!compact"
        :aria-label="t('notifications.delete')"
        class="mr-2 mt-1.5"
        icon="mdi:close"
        size="small"
        variant="text"
        @click="store.remove(notification)"
    />
  </li>
</template>
