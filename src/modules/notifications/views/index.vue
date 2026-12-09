<script lang="ts" setup>
definePage({meta: {titleKey: 'notifications.title', requiresAuth: true}})
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import PageTitle from '@/components/layout/PageTitle.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {usePageActions} from '@/composables/usePageActions'
import {useNotificationStore} from '@/stores/notifications'
import NotificationItem from '../components/NotificationItem.vue'

const {t} = useI18n()
const store = useNotificationStore()

usePageActions(() => [
  {id: 'notifications.markAllRead', labelKey: 'notifications.markAllRead', icon: 'mdi:check-all', enabled: () => store.unread > 0, disabledReasonKey: 'notifications.nothingUnread', run: () => store.markAllRead()},
])

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('notifications.title'), disabled: true},
])
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <PageTitle :title="t('notifications.pageTitle')"/>
        <p class="m-0 mt-1 text-sm text-medium-emphasis">{{ t('notifications.subtitle') }}</p>
      </div>
      <div v-if="store.items.length" class="flex gap-2">
        <v-btn :disabled="store.unread === 0" prepend-icon="mdi:check-all" @click="store.markAllRead()">
          {{ t('notifications.markAllRead') }}
        </v-btn>
        <ConfirmDialog :message="t('notifications.clear.confirm')" @confirm="store.clearAll()">
          <template #activator="{ props: dialogProps }">
            <v-btn color="error" prepend-icon="mdi:delete-sweep-outline" v-bind="dialogProps">{{ t('notifications.clear.all') }}</v-btn>
          </template>
        </ConfirmDialog>
      </div>
    </header>

    <div v-if="!store.loaded" class="flex min-h-60 items-center justify-center">
      <v-progress-circular color="primary" indeterminate size="48"/>
    </div>

    <v-alert v-else-if="store.loadFailed" type="error" variant="tonal">
      {{ t('notifications.loadFailed') }}
      <template #append>
        <v-btn size="small" @click="store.retry()">{{ t('notifications.retry') }}</v-btn>
      </template>
    </v-alert>

    <v-card v-else-if="store.items.length">
      <ul :aria-label="t('notifications.title')" class="m-0 list-none p-0">
        <NotificationItem v-for="item in store.items" :key="item.id" :notification="item"/>
      </ul>
    </v-card>

    <div v-else class="paper flex flex-col items-center gap-2 p-10 text-center">
      <v-icon color="medium-emphasis" size="40">mdi:bell-sleep-outline</v-icon>
      <h2 class="m-0 font-heading text-lg font-bold">{{ t('notifications.empty.label') }}</h2>
      <p class="m-0 text-sm text-medium-emphasis">{{ t('notifications.empty.hint') }}</p>
    </div>
  </v-container>
</template>
