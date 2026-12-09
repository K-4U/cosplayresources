<script lang="ts" setup>
definePage({
  meta: {
    titleKey: 'admin.news.title',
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
import {useRouter} from 'vue-router'
import {newsPath} from '@/utils/slugRoute'
import {useI18n} from 'vue-i18n'
import {usePageActions} from '@/composables/usePageActions'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {useData} from '@/composables/useData'
import {useDraftDeps} from '@/drafts/useDraftDeps'
import {formatDate} from '@/utils/dateFormat'
import {useDraftRows} from '@/drafts/useDraftRows'
import {NEWS_DRAFT_TYPE} from '@/modules/news/drafts/newsDraftType'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const client = useData({authMode: 'userPool'})
const toast = useToastStore()
const router = useRouter()

usePageActions(() => [
  {id: 'list.add', labelKey: 'news.add.title', icon: 'mdi:plus', run: () => router.push('/admin/news/add')},
])

/** `draftOnly`: never published, so it exists only as a private draft. */
type NewsRow = Schema['NewsItem']['type'] & { draftOnly?: boolean }

const draftDeps = useDraftDeps()
const items = ref<NewsRow[]>([])
const {rows: draftRows, reload: reloadDrafts} = useDraftRows({types: [NEWS_DRAFT_TYPE], onlyNew: true})
const draftItems = computed<NewsRow[]>(() => draftRows.value.map(row => ({
  id: row.entityId,
  title: row.payload.title ?? '',
  summary: row.payload.summary ?? '',
  content: row.payload.content ?? '',
  owner: row.owner,
  createdAt: row.createdAt ?? row.updatedAt ?? '',
  updatedAt: row.updatedAt ?? '',
  published: false,
  draftOnly: true,
} as NewsRow)))
const loading = ref(true)
const deletingId = ref<string | null>(null)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.news.breadcrumb'), disabled: true},
]

const sortedItems = computed(() => [...draftItems.value, ...items.value.filter(item => !draftRows.value.some(row => row.entityId === item.id))].sort((a, b) =>
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
))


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

async function deleteNewsItem(item: NewsRow) {
  deletingId.value = item.id
  try {
    // Through the entity, so a leftover draft goes with the item.
    const entity = await NEWS_DRAFT_TYPE.createEntity(draftDeps)
    if (await entity.load(item.id) === 'ready') await entity.remove()
    items.value = items.value.filter(entry => entry.id !== item.id)
    if (item.draftOnly) await reloadDrafts()
    toast.success(t('news.delete.success'))
  } catch (error: any) {
    captureHandledError(error, { context: 'NewsAdminList.delete' })
    console.error(error)
    toast.error(`${t('news.delete.failed')}: ${error.message || ''}`)
  } finally {
    deletingId.value = null
  }
}

onMounted(loadNews)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="flex items-center justify-between flex-wrap gap-3 mb-6">
      <h1 class="text-[28px] leading-9 font-heading font-black">{{ t('admin.news.title') }}</h1>
      <v-btn

          color="primary"
          prepend-icon="mdi:plus"
          to="/admin/news/add"
      >
        {{ t('news.add.title') }}
      </v-btn>
    </div>

    <div v-if="loading" class="flex items-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="48" color="primary" indeterminate/>
    </div>

    <v-card v-else-if="sortedItems.length" class="">
      <v-table>
        <thead>
        <tr>
          <th>{{ t('news.field.title') }}</th>
          <th>{{ t('news.field.published') }}</th>
          <th>{{ t('common.postedOn') }}</th>
          <th class="text-right">{{ t('admin.users.column.actions') }}</th>
        </tr>
        </thead>
        <tbody>
        <tr v-for="item in sortedItems" :key="item.id">
          <td class="font-medium">{{ item.title || t('drafts.untitled') }}</td>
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
            <div class="flex justify-end gap-2 py-2">
              <v-btn
                  :to="`/admin${newsPath(item)}`"

                  prepend-icon="mdi:pencil"
              >
                {{ t('news.editBreadcrumb') }}
              </v-btn>
              <ConfirmDialog :loading="deletingId === item.id" :message="t('news.delete.confirm')"
                             @confirm="deleteNewsItem(item)">
                <template #activator="{props: dialogProps}">
                  <v-btn

                      color="error"
                      prepend-icon="mdi:delete-outline"
                      v-bind="dialogProps"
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
