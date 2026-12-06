<script lang="ts" setup>
definePage({
  meta: {
    titleKey: 'admin.allTips.title',
    action: 'admin',
    subject: 'Tip',
    adminCard: {icon: 'mdi:lightbulb-on-outline', title: 'All Tips', description: 'Review and moderate community tips'}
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
import {isPublished} from '@/drafts/published'
import {useDraftDeps} from '@/drafts/useDraftDeps'
import {useDraftRows} from '@/drafts/useDraftRows'
import {formatDate} from '@/utils/dateFormat'
import {TIP_DRAFT_TYPE} from '@/modules/tips/drafts/tipDraftType'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const audit = useAuditLog()
const draftDeps = useDraftDeps()

/** `draftOnly`: never published, so it exists only as a private draft (edit it, there is nothing to unpublish or delete here). */
type TipRow = Schema['Tip']['type'] & { draftOnly?: boolean }

const tips = ref<TipRow[]>([])
const {rows: draftRows} = useDraftRows({types: [TIP_DRAFT_TYPE], onlyNew: true})
const draftTips = computed<TipRow[]>(() => draftRows.value.map(row => ({
  id: row.entityId,
  title: row.payload.title ?? '',
  skillLevel: row.payload.skillLevel ?? null,
  owner: row.owner,
  createdAt: row.createdAt ?? row.updatedAt ?? '',
  updatedAt: row.updatedAt ?? '',
  published: false,
  deletedAt: null,
  draftOnly: true,
} as TipRow)))
const loading = ref(false)
const showDeleted = ref(false)
const search = ref('')
const searchField = useTemplateRef<{ focus: () => void }>('searchField')
useSearchFieldAction(searchField)

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.allTips.breadcrumb'), disabled: true},
])

const headers = [
  {title: t('admin.allTips.colTitle'), key: 'title', sortable: true},
  {title: t('admin.allTips.colStatus'), key: 'status', sortable: false},
  {title: t('admin.allTips.colSkill'), key: 'skillLevel', sortable: true},
  {title: t('admin.allTips.colAdded'), key: 'createdAt', sortable: true},
  {title: '', key: 'actions', sortable: false, align: 'end' as const},
]

const visibleTips = computed(() => [
  ...draftTips.value,
  ...tips.value.filter(tip => showDeleted.value ? true : !tip.deletedAt),
])


async function loadData() {
  loading.value = true
  try {
    const {data} = await client.models.Tip.list({authMode: 'userPool'})
    tips.value = [...data].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  } finally {
    loading.value = false
  }
}

/** Takes a tip offline or puts it back, through the entity so it is audited like every other change. */
async function togglePublished(tip: TipRow) {
  const next = !isPublished(tip)
  try {
    const entity = await TIP_DRAFT_TYPE.createEntity(draftDeps)
    if (await entity.load(tip.id) !== 'ready') throw new Error('Tip not found')
    if (next) await entity.republish()
    else await entity.unpublish()
    tip.published = next
    toast.success(next ? t('admin.allTips.published') : t('admin.allTips.unpublished'))
  } catch (e: any) {
    captureHandledError(e, {context: 'TipsAdmin.softDelete'})
    toast.error(e.message)
  }
}

async function softDelete(tip: TipRow) {
  try {
    const deletedAt = new Date().toISOString()
    await client.models.Tip.update({id: tip.id, deletedAt}, {authMode: 'userPool'})
    tip.deletedAt = deletedAt
    await audit.log({entityType: 'Tip', entityId: tip.id, entityLabel: tip.title, action: 'soft_delete'})
    toast.success(t('admin.allTips.deleted'))
  } catch (e: any) {
    captureHandledError(e, {context: 'TipsAdmin.restore'})
    toast.error(e.message)
  }
}

async function restore(tip: TipRow) {
  try {
    await client.models.Tip.update({id: tip.id, deletedAt: null}, {authMode: 'userPool'})
    tip.deletedAt = null
    await audit.log({entityType: 'Tip', entityId: tip.id, entityLabel: tip.title, action: 'update', field: 'deletedAt', oldValue: 'deleted', newValue: null})
    toast.success(t('admin.allTips.restored'))
  } catch (e: any) {
    captureHandledError(e, {context: 'TipsAdmin.hardDelete'})
    toast.error(e.message)
  }
}

async function hardDelete(tip: TipRow) {
  try {
    // Through the entity, so the draft and the tip's images go too, and the deletion is audited.
    const entity = await TIP_DRAFT_TYPE.createEntity(draftDeps)
    if (await entity.load(tip.id) === 'ready') await entity.remove()
    tips.value = tips.value.filter(t => t.id !== tip.id)
    toast.success(t('admin.allTips.hardDeleted'))
  } catch (e: any) {
    captureHandledError(e, {context: 'TipsAdmin.approve'})
    toast.error(e.message)
  }
}

onMounted(loadData)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <div class="flex items-center gap-3 mb-6 flex-wrap">
      <h1 class="text-[28px] leading-9 font-heading">{{ t('admin.allTips.title') }}</h1>
      <v-spacer/>
      <v-switch
          v-model="showDeleted"
          :label="t('admin.allTips.showDeleted')"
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
          :items="visibleTips"
          :loading="loading"
          :search="search"
          item-value="id"
      >
        <!-- Title column -->
        <template #item.title="{item}">
          <a
              :href="item.draftOnly ? `/tips/${item.id}/edit?from=admin` : `/tips/${item.id}`"
              class="font-medium no-underline text-high-emphasis"
              target="_blank"
          >{{ item.title || t('admin.allTips.untitled') }}</a>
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
                item.deletedAt ? t('admin.allTips.statusDeleted') : (isPublished(item) ? t('admin.allTips.statusPublished') : t('admin.allTips.statusDraft'))
              }}
            </v-chip>
          </div>
        </template>

        <!-- Skill level column -->
        <template #item.skillLevel="{item}">
          <div v-if="item.skillLevel" class="flex items-center gap-1">
            <v-icon color="amber" size="14">mdi:star</v-icon>
            <span class="text-xs">{{ item.skillLevel }}/5</span>
          </div>
          <span v-else class="text-xs text-disabled">—</span>
        </template>

        <!-- Created at column -->
        <template #item.createdAt="{item}">
          <span class="text-xs text-medium-emphasis">{{ formatDate(item.createdAt) }}</span>
        </template>

        <!-- Actions column -->
        <template #item.actions="{item}">
          <div class="flex gap-1 justify-end">
            <v-btn variant="text"
                :to="`/tips/${item.id}/edit?from=admin`"
                density="compact"
                icon="mdi:pencil"
            />
            <v-btn v-if="!item.draftOnly" variant="text"
                :icon="isPublished(item) ? 'mdi:eye-off-outline' : 'mdi:eye-outline'"
                :title="isPublished(item) ? t('admin.allTips.unpublish') : t('admin.allTips.publish')"
                density="compact"
                @click="togglePublished(item)"
            />
            <template v-if="item.draftOnly"/>
            <template v-else-if="!item.deletedAt">
              <ConfirmDialog :message="t('admin.allTips.softDeleteConfirm')" @confirm="softDelete(item)">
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
                  :title="t('admin.allTips.restore')"
                  color="success"
                  density="compact"
                  icon="mdi:restore"
                  @click="restore(item)"
              />
              <ConfirmDialog :message="t('admin.allTips.hardDeleteConfirm')" @confirm="hardDelete(item)">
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
