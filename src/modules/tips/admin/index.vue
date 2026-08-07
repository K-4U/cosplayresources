<script lang="ts" setup>
definePage({
  meta: {
    action: 'admin',
    subject: 'Tip',
    adminCard: {icon: 'mdi:lightbulb-on-outline', title: 'All Tips', description: 'Review and moderate community tips'}
  }
})
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()

type TipRow = Schema['Tip']['type']

const tips = ref<TipRow[]>([])
const loading = ref(false)
const showDeleted = ref(false)
const search = ref('')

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

const visibleTips = computed(() =>
    tips.value.filter(tip => showDeleted.value ? true : !tip.deletedAt)
)

function formatDate(iso: string | null | undefined) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString()
}

async function loadData() {
  loading.value = true
  try {
    const {data} = await client.models.Tip.list({authMode: 'userPool'})
    tips.value = [...data].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  } finally {
    loading.value = false
  }
}

async function togglePublished(tip: TipRow) {
  const next = !tip.published
  try {
    await client.models.Tip.update({id: tip.id, published: next}, {authMode: 'userPool'})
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
    toast.success(t('admin.allTips.restored'))
  } catch (e: any) {
    captureHandledError(e, {context: 'TipsAdmin.hardDelete'})
    toast.error(e.message)
  }
}

async function hardDelete(tip: TipRow) {
  try {
    await client.models.Tip.delete({id: tip.id}, {authMode: 'userPool'})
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
    <div class="d-flex align-center gap-3 mb-6 flex-wrap">
      <h1 class="text-headline-medium">{{ t('admin.allTips.title') }}</h1>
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

    <v-card class="tactile-card" elevation="0">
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
          :items="visibleTips"
          :loading="loading"
          :search="search"
          item-value="id"
      >
        <!-- Title column -->
        <template #item.title="{item}">
          <a
              :href="`/tips/${item.id}`"
              class="font-weight-medium text-decoration-none text-high-emphasis"
              target="_blank"
          >{{ item.title || t('admin.allTips.untitled') }}</a>
        </template>

        <!-- Status column -->
        <template #item.status="{item}">
          <div class="d-flex gap-1 flex-wrap">
            <v-chip
                :color="item.deletedAt ? 'error' : (item.published ? 'success' : 'warning')"
                size="x-small"
                variant="tonal"
            >
              {{
                item.deletedAt ? t('admin.allTips.statusDeleted') : (item.published ? t('admin.allTips.statusPublished') : t('admin.allTips.statusDraft'))
              }}
            </v-chip>
          </div>
        </template>

        <!-- Skill level column -->
        <template #item.skillLevel="{item}">
          <div v-if="item.skillLevel" class="d-flex align-center gap-1">
            <v-icon color="amber" size="14">mdi:star</v-icon>
            <span class="text-body-small">{{ item.skillLevel }}/5</span>
          </div>
          <span v-else class="text-body-small text-disabled">—</span>
        </template>

        <!-- Created at column -->
        <template #item.createdAt="{item}">
          <span class="text-body-small text-medium-emphasis">{{ formatDate(item.createdAt) }}</span>
        </template>

        <!-- Actions column -->
        <template #item.actions="{item}">
          <div class="d-flex gap-1 justify-end">
            <v-btn
                :to="`/tips/${item.id}/edit?from=admin`"
                density="compact"
                icon="mdi:pencil"
                variant="text"
            />
            <v-btn
                :icon="item.published ? 'mdi:eye-off-outline' : 'mdi:eye-outline'"
                :title="item.published ? t('admin.allTips.unpublish') : t('admin.allTips.publish')"
                density="compact"
                variant="text"
                @click="togglePublished(item)"
            />
            <template v-if="!item.deletedAt">
              <ConfirmDialog :message="t('admin.allTips.softDeleteConfirm')" @confirm="softDelete(item)">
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
                  :title="t('admin.allTips.restore')"
                  color="success"
                  density="compact"
                  icon="mdi:restore"
                  variant="text"
                  @click="restore(item)"
              />
              <ConfirmDialog :message="t('admin.allTips.hardDeleteConfirm')" @confirm="hardDelete(item)">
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
