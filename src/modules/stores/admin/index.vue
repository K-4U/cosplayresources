<script lang="ts" setup>
definePage({
  meta: {
    titleKey: 'admin.allStores.title',
    action: 'admin',
    subject: 'Store',
    adminCard: {
      icon: 'mdi:store-outline',
      title: 'All Stores',
      description: 'Review and moderate community store listings'
    }
  }
})
import {computed, onMounted, ref, useTemplateRef} from 'vue'
import {useI18n} from 'vue-i18n'
import {useSearchFieldAction} from '@/composables/useSearchFieldAction'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {useAuditLog} from '@/composables/useAuditLog'
import {useData} from '@/composables/useData'
import {useDraftDeps} from '@/drafts/useDraftDeps'
import {useDraftRows} from '@/drafts/useDraftRows'
import {STORE_DRAFT_TYPE} from '@/modules/stores/drafts/storeDraftType'
import {isPublished} from '@/drafts/published'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'
import {formatDate} from '@/utils/dateFormat'
import {useAuth} from '@/modules/users/composables/useAuth'
import DraftUnpublishDialog from '@/drafts/components/DraftUnpublishDialog.vue'
import {STORE_UNPUBLISH_REASONS} from '@/modules/stores/storeOptions'
import type {UnpublishOptions} from '@/drafts/DraftEntity'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const audit = useAuditLog()
const draftDeps = useDraftDeps()
const {user} = useAuth()

/** Taking somebody else's store offline needs a reason (the owner sees it in a banner); your own store needs none. */
const needsReason = (store: StoreRow) => isPublished(store) && store.owner !== user.value?.userId
const unpublishReasonKey = (reason: string) => `stores.feedback.unpublishReasons.${reason}`

/** `draftOnly`: never published, so it exists only as a private draft (edit it, there is nothing to unpublish or delete here). */
type StoreRow = Schema['Store']['type'] & { draftOnly?: boolean }

const stores = ref<StoreRow[]>([])
const {rows: draftRows} = useDraftRows({types: [STORE_DRAFT_TYPE], onlyNew: true})
const draftStores = computed<StoreRow[]>(() => draftRows.value.map(row => ({
  id: row.entityId,
  name: row.payload.name ?? '',
  url: row.payload.url ?? '',
  faviconUrl: row.payload.faviconUrl || null,
  owner: row.owner,
  createdAt: row.createdAt ?? row.updatedAt ?? '',
  updatedAt: row.updatedAt ?? '',
  published: false,
  deletedAt: null,
  draftOnly: true,
} as unknown as StoreRow)))
const storeTags = ref<Schema['StoreTag']['type'][]>([])
const loading = ref(false)
const showDeleted = ref(false)
const search = ref('')
const searchField = useTemplateRef<{ focus: () => void }>('searchField')
useSearchFieldAction(searchField)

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

const visibleStores = computed(() => [
  ...draftStores.value,
  ...stores.value.filter(s => showDeleted.value ? true : !s.deletedAt),
])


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

/** Takes a store offline or puts it back, through the entity so it is audited like every other change. */
async function togglePublished(store: StoreRow, options?: UnpublishOptions) {
  const next = !isPublished(store)
  try {
    const entity = await STORE_DRAFT_TYPE.createEntity(draftDeps)
    if (await entity.load(store.id) !== 'ready') throw new Error('Store not found')
    if (next) await entity.republish()
    else await entity.unpublish(options)
    store.published = next
    toast.success(next ? t('admin.allStores.published') : t('admin.allStores.unpublished'))
  } catch (e: any) {
    captureHandledError(e, { context: 'StoresAdmin.togglePublished' })
    toast.error(e.message)
  }
}

async function softDelete(store: StoreRow) {
  try {
    const deletedAt = new Date().toISOString()
    await client.models.Store.update({id: store.id, deletedAt}, {authMode: 'userPool'})
    store.deletedAt = deletedAt
    await audit.log({entityType: 'Store', entityId: store.id, entityLabel: store.name, action: 'soft_delete'})
    toast.success(t('admin.allStores.deleted'))
  } catch (e: any) {
    captureHandledError(e, { context: 'StoresAdmin.softDelete' })
    toast.error(e.message)
  }
}

async function restore(store: StoreRow) {
  try {
    await client.models.Store.update({id: store.id, deletedAt: null}, {authMode: 'userPool'})
    store.deletedAt = null
    await audit.log({entityType: 'Store', entityId: store.id, entityLabel: store.name, action: 'update', field: 'deletedAt', oldValue: 'deleted', newValue: null})
    toast.success(t('admin.allStores.restored'))
  } catch (e: any) {
    captureHandledError(e, { context: 'StoresAdmin.restore' })
    toast.error(e.message)
  }
}

async function hardDelete(store: StoreRow) {
  try {
    // Through the entity, so a leftover draft goes too, and the deletion is audited.
    const entity = await STORE_DRAFT_TYPE.createEntity(draftDeps)
    if (await entity.load(store.id) === 'ready') await entity.remove()
    stores.value = stores.value.filter(s => s.id !== store.id)
    toast.success(t('admin.allStores.hardDeleted'))
  } catch (e: any) {
    captureHandledError(e, { context: 'StoresAdmin.hardDelete' })
    toast.error(e.message)
  }
}

onMounted(loadData)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <div class="flex items-center gap-3 mb-6 flex-wrap">
      <h1 class="text-[28px] leading-9 font-heading">{{ t('admin.allStores.title') }}</h1>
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

    <v-card class="">
      <v-card-text class="pb-0">
        <v-text-field
            ref="searchField"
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
              :href="item.draftOnly ? `/stores/${item.id}/edit?from=admin` : `/stores/${item.id}`"
              class="font-medium no-underline text-high-emphasis"
              target="_blank"
          >{{ item.name || t('admin.allStores.untitled') }}</a>
        </template>

        <!-- URL column -->
        <template #item.url="{item}">
          <a
              v-if="item.url"
              :href="item.url"
              class="text-xs text-medium-emphasis no-underline"
              rel="noopener"
              target="_blank"
          >{{ item.url }}</a>
        </template>

        <!-- Status column -->
        <template #item.status="{item}">
          <div class="flex gap-1 flex-wrap">
            <v-chip
                :color="item.deletedAt ? 'error' : (isPublished(item) ? 'success' : 'warning')"
                size="x-small"
                variant="tonal"
            >
              {{
                item.deletedAt ? t('admin.allStores.statusDeleted') : (isPublished(item) ? t('admin.allStores.statusPublished') : t('admin.allStores.statusDraft'))
              }}
            </v-chip>
          </div>
        </template>

        <!-- Created at column -->
        <template #item.createdAt="{item}">
          <span class="text-xs text-medium-emphasis">{{ formatDate(item.createdAt) }}</span>
        </template>

        <!-- Actions column -->
        <template #item.actions="{item}">
          <div class="flex gap-1 justify-end">
            <v-btn variant="text"
                :to="`/stores/${item.id}/edit?from=admin`"
                density="compact"
                icon="mdi:pencil"
            />
            <DraftUnpublishDialog
                v-if="!item.draftOnly && needsReason(item)"
                :item="t(STORE_DRAFT_TYPE.itemKey).toLowerCase()"
                :reason-key="unpublishReasonKey"
                :reasons="STORE_UNPUBLISH_REASONS"
                @confirm="togglePublished(item, $event)"
            >
              <template #activator="{props: dp}">
                <v-btn variant="text"
                    :title="t('admin.allStores.unpublish')"
                    density="compact"
                    icon="mdi:eye-off-outline"
                    v-bind="dp"
                />
              </template>
            </DraftUnpublishDialog>
            <v-btn v-else-if="!item.draftOnly" variant="text"
                :icon="isPublished(item) ? 'mdi:eye-off-outline' : 'mdi:eye-outline'"
                :title="isPublished(item) ? t('admin.allStores.unpublish') : t('admin.allStores.publish')"
                density="compact"
                @click="togglePublished(item)"
            />
            <template v-if="item.draftOnly"/>
            <template v-else-if="!item.deletedAt">
              <ConfirmDialog :message="t('admin.allStores.softDeleteConfirm')" @confirm="softDelete(item)">
                <template #activator="{props: dp}">
                  <v-btn variant="text"
                      color="warning"
                      density="compact"
                      icon="mdi:delete-outline"
                      v-bind="dp"
                  />
                </template>
              </ConfirmDialog>
            </template>
            <template v-else>
              <v-btn variant="text"
                  :title="t('admin.allStores.restore')"
                  color="success"
                  density="compact"
                  icon="mdi:restore"
                  @click="restore(item)"
              />
              <ConfirmDialog :message="t('admin.allStores.hardDeleteConfirm')" @confirm="hardDelete(item)">
                <template #activator="{props: dp}">
                  <v-btn variant="text"
                      color="error"
                      density="compact"
                      icon="mdi:delete-forever"
                      v-bind="dp"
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
