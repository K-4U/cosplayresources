<script lang="ts" setup>
definePage({
  meta: {
    action: 'admin',
    subject: 'Store',
    adminCard: {
      icon: 'mdi:store-outline',
      title: 'All Stores',
      description: 'Review and moderate community store listings'
    }
  }
})
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()

type StoreRow = Schema['Store']['type']

const stores = ref<StoreRow[]>([])
const storeTags = ref<Schema['StoreTag']['type'][]>([])
const loading = ref(false)
const showDeleted = ref(false)
const search = ref('')

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.allStores.breadcrumb'), disabled: true},
])

const headers = [
  {title: '', key: 'favicon', sortable: false, width: 48},
  {title: t('admin.allStores.colName'), key: 'name', sortable: true},
  {title: t('admin.allStores.colUrl'), key: 'url', sortable: false},
  {title: t('admin.allStores.colStatus'), key: 'status', sortable: false},
  {title: t('admin.allStores.colAdded'), key: 'createdAt', sortable: true},
  {title: '', key: 'actions', sortable: false, align: 'end' as const},
]

const visibleStores = computed(() =>
    stores.value.filter(s => showDeleted.value ? true : !s.deletedAt)
)

const tagById = computed(() =>
    storeTags.value.reduce<Record<string, Schema['StoreTag']['type']>>((acc, t) => {
      acc[t.id] = t
      return acc
    }, {})
)

function formatDate(iso: string | null | undefined) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString()
}

async function loadData() {
  loading.value = true
  try {
    const [storesRes, tagsRes] = await Promise.all([
      client.models.Store.list({authMode: 'userPool'}),
      client.models.StoreTag.list({}),
    ])
    stores.value = [...storesRes.data].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
    storeTags.value = tagsRes.data
  } finally {
    loading.value = false
  }
}

async function togglePublished(store: StoreRow) {
  const wasPublished = store.published !== false
  try {
    await client.models.Store.update(
        {id: store.id, published: !wasPublished},
        {authMode: 'userPool'}
    )
    store.published = !wasPublished
    toast.success(wasPublished ? t('admin.allStores.unpublished') : t('admin.allStores.published'))
  } catch (e: any) {
    toast.error(e.message)
  }
}

async function softDelete(store: StoreRow) {
  try {
    const deletedAt = new Date().toISOString()
    await client.models.Store.update({id: store.id, deletedAt}, {authMode: 'userPool'})
    store.deletedAt = deletedAt
    toast.success(t('admin.allStores.deleted'))
  } catch (e: any) {
    toast.error(e.message)
  }
}

async function restore(store: StoreRow) {
  try {
    await client.models.Store.update({id: store.id, deletedAt: null}, {authMode: 'userPool'})
    store.deletedAt = null
    toast.success(t('admin.allStores.restored'))
  } catch (e: any) {
    toast.error(e.message)
  }
}

async function hardDelete(store: StoreRow) {
  try {
    await client.models.Store.delete({id: store.id}, {authMode: 'userPool'})
    stores.value = stores.value.filter(s => s.id !== store.id)
    toast.success(t('admin.allStores.hardDeleted'))
  } catch (e: any) {
    toast.error(e.message)
  }
}

onMounted(loadData)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <div class="d-flex align-center gap-3 mb-6 flex-wrap">
      <h1 class="text-h4">{{ t('admin.allStores.title') }}</h1>
      <v-spacer/>
      <v-switch
          v-model="showDeleted"
          :label="t('admin.allStores.showDeleted')"
          color="warning"
          density="compact"
          hide-details
          inset
      />
    </div>

    <v-card class="glass-card" elevation="0">
      <v-card-text class="pb-0">
        <v-text-field
            v-model="search"
            :placeholder="t('common.search')"
            class="mb-2"
            clearable
            density="compact"
            hide-details
            prepend-inner-icon="mdi:magnify"
            variant="outlined"
        />
      </v-card-text>
      <v-data-table
          :headers="headers"
          :items="visibleStores"
          :loading="loading"
          :search="search"
          item-value="id"
      >
        <!-- Favicon column -->
        <template #item.favicon="{item}">
          <img
              v-if="item.faviconUrl"
              :alt="item.name ?? ''"
              :src="item.faviconUrl"
              class="rounded"
              height="24"
              width="24"
              @error="($event.target as HTMLImageElement).style.display = 'none'"
          />
          <v-icon v-else color="medium-emphasis" size="20">mdi:store</v-icon>
        </template>

        <!-- Name column -->
        <template #item.name="{item}">
          <a
              :href="`/stores/${item.id}`"
              class="font-weight-medium text-decoration-none text-high-emphasis"
              target="_blank"
          >{{ item.name }}</a>
        </template>

        <!-- URL column -->
        <template #item.url="{item}">
          <a
              v-if="item.url"
              :href="item.url"
              class="text-caption text-medium-emphasis text-decoration-none"
              rel="noopener"
              target="_blank"
          >{{ item.url }}</a>
        </template>

        <!-- Status column -->
        <template #item.status="{item}">
          <div class="d-flex gap-1 flex-wrap">
            <v-chip
                :color="item.deletedAt ? 'error' : (item.published === false ? 'warning' : 'success')"
                size="x-small"
                variant="tonal"
            >
              {{
                item.deletedAt ? t('admin.allStores.statusDeleted') : (item.published === false ? t('admin.allStores.statusUnpublished') : t('admin.allStores.statusPublished'))
              }}
            </v-chip>
          </div>
        </template>

        <!-- Created at column -->
        <template #item.createdAt="{item}">
          <span class="text-caption text-medium-emphasis">{{ formatDate(item.createdAt) }}</span>
        </template>

        <!-- Actions column -->
        <template #item.actions="{item}">
          <div class="d-flex gap-1 justify-end">
            <v-btn
                :to="`/stores/${item.id}/edit?from=admin`"
                density="compact"
                icon="mdi:pencil"
                variant="text"
            />
            <v-btn
                :icon="item.published === false ? 'mdi:eye-outline' : 'mdi:eye-off-outline'"
                :title="item.published === false ? t('admin.allStores.publish') : t('admin.allStores.unpublish')"
                density="compact"
                variant="text"
                @click="togglePublished(item)"
            />
            <template v-if="!item.deletedAt">
              <ConfirmDialog :message="t('admin.allStores.softDeleteConfirm')" @confirm="softDelete(item)">
                <template #activator="{props: dp}">
                  <v-btn
                      color="warning"
                      density="compact"
                      icon="mdi:delete-outline"
                      v-bind="dp"
                      variant="text"
                  />
                </template>
              </ConfirmDialog>
            </template>
            <template v-else>
              <v-btn
                  :title="t('admin.allStores.restore')"
                  color="success"
                  density="compact"
                  icon="mdi:restore"
                  variant="text"
                  @click="restore(item)"
              />
              <ConfirmDialog :message="t('admin.allStores.hardDeleteConfirm')" @confirm="hardDelete(item)">
                <template #activator="{props: dp}">
                  <v-btn
                      color="error"
                      density="compact"
                      icon="mdi:delete-forever"
                      v-bind="dp"
                      variant="text"
                  />
                </template>
              </ConfirmDialog>
            </template>
          </div>
        </template>
      </v-data-table>
    </v-card>
  </v-container>
</template>
