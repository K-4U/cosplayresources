<script lang="ts" setup>
import {tipPath} from '@/utils/slugRoute'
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
import {useData} from '@/composables/useData'
import {isPublished} from '@/drafts/published'
import DraftUnpublishDialog from '@/drafts/components/DraftUnpublishDialog.vue'
import type {UnpublishOptions} from '@/drafts/DraftEntity'
import {useDraftDeps} from '@/drafts/useDraftDeps'
import {useAuth} from '@/modules/users/composables/useAuth'
import {TIP_UNPUBLISH_REASONS} from '@/modules/tips/tipFeedbackOptions'
import {useDraftRows} from '@/drafts/useDraftRows'
import {formatDate} from '@/utils/dateFormat'
import {TIP_DRAFT_TYPE} from '@/modules/tips/drafts/tipDraftType'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const draftDeps = useDraftDeps()
const {user} = useAuth()

/** A moderator taking somebody else's tip offline says why; the owner gives none. */
const needsReason = (tip: TipRow) => isPublished(tip) && tip.owner !== user.value?.userId
const unpublishReasonKey = (reason: string) => `tips.feedback.unpublishReasons.${reason}`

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
  {title: t('admin.allTips.col.title'), key: 'title', sortable: true},
  {title: t('admin.allTips.col.status'), key: 'status', sortable: false},
  {title: t('admin.allTips.col.skill'), key: 'skillLevel', sortable: true},
  {title: t('admin.allTips.col.added'), key: 'createdAt', sortable: true},
  {title: '', key: 'actions', sortable: false, align: 'end' as const},
]

const visibleTips = computed(() => [
  ...draftTips.value,
  ...tips.value.filter(tip => !draftRows.value.some(row => row.entityId === tip.id)).filter(tip => showDeleted.value ? true : !tip.deletedAt),
])


async function loadData() {
  loading.value = true
  try {
    const {data} = await client.models.Tip.list()
    tips.value = [...data].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  } finally {
    loading.value = false
  }
}

/** Takes a tip offline or puts it back, through the entity. */
async function togglePublished(tip: TipRow, options?: UnpublishOptions) {
  const next = !isPublished(tip)
  try {
    const entity = await TIP_DRAFT_TYPE.createEntity(draftDeps)
    if (await entity.load(tip.id) !== 'ready') throw new Error('Tip not found')
    if (next) await entity.republish()
    else await entity.unpublish(options)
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
    await client.models.Tip.update({id: tip.id, deletedAt})
    tip.deletedAt = deletedAt
    toast.success(t('admin.allTips.deleted'))
  } catch (e: any) {
    captureHandledError(e, {context: 'TipsAdmin.softDelete'})
    toast.error(e.message)
  }
}

async function restore(tip: TipRow) {
  try {
    await client.models.Tip.update({id: tip.id, deletedAt: null})
    tip.deletedAt = null
    toast.success(t('admin.allTips.restored'))
  } catch (e: any) {
    captureHandledError(e, {context: 'TipsAdmin.restore'})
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
              :href="item.draftOnly ? `${tipPath(item)}/edit?from=admin` : tipPath(item)"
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
                item.deletedAt ? t('admin.allTips.status.deleted') : (isPublished(item) ? t('admin.allTips.status.published') : t('admin.allTips.status.draft'))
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
                :to="`${tipPath(item)}/edit?from=admin`"
                density="compact"
                icon="mdi:pencil"
            />
            <DraftUnpublishDialog
                v-if="!item.draftOnly && needsReason(item)"
                :item="t(TIP_DRAFT_TYPE.itemKey).toLowerCase()"
                :reason-key="unpublishReasonKey"
                :reasons="TIP_UNPUBLISH_REASONS"
                @confirm="togglePublished(item, $event)"
            >
              <template #activator="{props: dp}">
                <v-btn variant="text"
                    :title="t('admin.allTips.unpublish')"
                    :aria-label="t('admin.allTips.unpublish')"
                    density="compact"
                    icon="mdi:eye-off-outline"
                    v-bind="dp"
                />
              </template>
            </DraftUnpublishDialog>
            <v-btn v-else-if="!item.draftOnly" variant="text"
                :icon="isPublished(item) ? 'mdi:eye-off-outline' : 'mdi:eye-outline'"
                :title="isPublished(item) ? t('admin.allTips.unpublish') : t('admin.allTips.publish')"
                :aria-label="isPublished(item) ? t('admin.allTips.unpublish') : t('admin.allTips.publish')"
                density="compact"
                @click="togglePublished(item)"
            />
            <template v-if="item.draftOnly"/>
            <template v-else-if="!item.deletedAt">
              <ConfirmDialog :message="t('admin.allTips.softDeleteConfirm')" @confirm="softDelete(item)">
                <template #activator="{props: dp}">
                  <v-btn variant="text"
                      color="warning"
                      :aria-label="t('common.delete')"
                      :title="t('common.delete')"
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
                  :aria-label="t('admin.allTips.restore')"
                  color="success"
                  density="compact"
                  icon="mdi:restore"
                  @click="restore(item)"
              />
            </template>
          </div>
        </template>
      </v-data-table>
    </v-card>
  </v-container>
</template>
