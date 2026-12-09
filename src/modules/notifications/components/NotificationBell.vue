<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import BottomSheetMenu from '@/components/ui/BottomSheetMenu.vue'
import {useNotificationStore} from '@/stores/notifications'
import NotificationItem from './NotificationItem.vue'

/** The bell of the app bar: unread badge, and the latest notifications in a dropdown (a bottom sheet on a phone). */
const MAX_IN_DROPDOWN = 5

const {t} = useI18n()
const store = useNotificationStore()
const latest = computed(() => store.items.slice(0, MAX_IN_DROPDOWN))
const label = computed(() => store.unread > 0 ? t('notifications.bell.unread', {count: store.unread}) : t('notifications.bell.label'))
</script>

<template>
  <BottomSheetMenu :offset="[8, 0]" :title="t('notifications.title')" location="bottom end">
    <template #activator="{ props: menuProps }">
      <v-btn :aria-label="label" class="mr-1 overflow-visible!" icon v-bind="menuProps">
        <v-badge
            :class="{'bell-badge--compact': store.unread <= 99}"
            :content="store.unread > 99 ? '99+' : store.unread"
            :model-value="store.unread > 0"
            color="error"
            floating
            rounded="pill"
        >
          <v-icon>mdi:bell-outline</v-icon>
        </v-badge>
      </v-btn>
    </template>

    <v-card class="w-full min-w-0 sm:w-96">
      <div class="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
        <h2 class="m-0 font-heading text-base font-bold">{{ t('notifications.title') }}</h2>
        <v-btn v-if="store.unread > 0" size="small" variant="text" @click.stop="store.markAllRead()">
          {{ t('notifications.markAllRead') }}
        </v-btn>
      </div>

      <ul v-if="latest.length" class="m-0 list-none p-0">
        <NotificationItem v-for="item in latest" :key="item.id" :notification="item" compact/>
      </ul>
      <p v-else class="m-0 px-4 py-6 text-center text-sm text-medium-emphasis">{{ t('notifications.empty.label') }}</p>

      <div class="border-t border-line p-2">
        <v-btn block size="small" to="/notifications" variant="text">{{ t('notifications.seeAll') }}</v-btn>
      </div>
    </v-card>
  </BottomSheetMenu>
</template>

<style scoped>
/* One or two digits fit the 20px badge as a circle; "99+" keeps its pill padding. */
.bell-badge--compact :deep(.v-badge__badge) {
  padding-inline: 0;
}
</style>
