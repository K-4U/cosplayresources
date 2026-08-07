<script lang="ts" setup>
definePage({
  meta: {
    action: 'admin',
    subject: 'News',
    adminCard: {
      icon: 'mdi:newspaper-variant',
      title: 'All News',
      description: 'Create and manage community news and announcements'
    }
  }
})
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {useAuditLog} from '@/composables/useAuditLog'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const client = useData({authMode: 'userPool'})
const audit = useAuditLog()
const toast = useToastStore()

const items = ref<Schema['NewsItem']['type'][]>([])
const loading = ref(true)
const deletingId = ref<string | null>(null)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.news.breadcrumb'), disabled: true},
]

const sortedItems = computed(() => [...items.value].sort((a, b) =>
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
))

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

async function loadNews() {
  loading.value = true
  try {
    const {data} = await client.models.NewsItem.list({limit: 1000})
    items.value = data
  } catch (error) {
    captureHandledError(error, { context: 'NewsAdminList.load' })
    console.error('Failed to load admin news:', error)
    items.value = []
  } finally {
    loading.value = false
  }
}

async function deleteNewsItem(item: Schema['NewsItem']['type']) {
  deletingId.value = item.id
  try {
    await client.models.NewsItem.delete({id: item.id}, {authMode: 'userPool'})
    items.value = items.value.filter(entry => entry.id !== item.id)
    await audit.log({
      entityType: 'NewsItem',
      entityId: item.id,
      entityLabel: item.title,
      action: 'delete',
      oldValue: JSON.stringify({title: item.title}),
    })
    toast.success(t('news.deleteSuccess'))
  } catch (error: any) {
    captureHandledError(error, { context: 'NewsAdminList.delete' })
    console.error(error)
    toast.error(`${t('news.deleteFailed')}: ${error.message || ''}`)
  } finally {
    deletingId.value = null
  }
}

onMounted(loadNews)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="d-flex align-center justify-space-between flex-wrap ga-3 mb-6">
      <h1 class="text-headline-medium font-weight-black">{{ t('admin.news.title') }}</h1>
      <v-btn

          color="primary"
          prepend-icon="mdi:plus"
          to="/admin/news/add"
      >
        {{ t('news.addTitle') }}
      </v-btn>
    </div>

    <div v-if="loading" class="d-flex align-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="48" color="primary" indeterminate/>
    </div>

    <v-card v-else-if="sortedItems.length" class="tactile-card" elevation="0">
      <v-table>
        <thead>
        <tr>
          <th>{{ t('news.fieldTitle') }}</th>
          <th>{{ t('news.fieldPublished') }}</th>
          <th>{{ t('common.postedOn') }}</th>
          <th class="text-right">{{ t('admin.users.columnActions') }}</th>
        </tr>
        </thead>
        <tbody>
        <tr v-for="item in sortedItems" :key="item.id">
          <td class="font-weight-medium">{{ item.title }}</td>
          <td>
            <v-chip
                :color="item.published ? 'success' : 'warning'"
                size="small"
                variant="tonal"
            >
              {{ item.published ? t('news.published') : t('news.draft') }}
            </v-chip>
          </td>
          <td>{{ formatDate(item.createdAt) }}</td>
          <td>
            <div class="d-flex justify-end ga-2 py-2">
              <v-btn
                  :to="`/admin/news/${item.id}`"

                  prepend-icon="mdi:pencil"
                  variant="text"
              >
                {{ t('news.editBreadcrumb') }}
              </v-btn>
              <ConfirmDialog :loading="deletingId === item.id" :message="t('news.deleteConfirm')"
                             @confirm="deleteNewsItem(item)">
                <template #activator="{props: dialogProps}">
                  <v-btn

                      color="error"
                      prepend-icon="mdi:delete-outline"
                      v-bind="dialogProps"
                      variant="text"
                  >
                    {{ t('common.delete') }}
                  </v-btn>
                </template>
              </ConfirmDialog>
            </div>
          </td>
        </tr>
        </tbody>
      </v-table>
    </v-card>

    <v-empty-state
        v-else
        :title="t('news.noNews')"
        icon="mdi:newspaper-variant-outline"
    />
  </v-container>
</template>
