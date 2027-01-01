<script lang="ts" setup>
definePage({
  meta: {
    titleKey: 'admin.audit.title',
    action: 'admin',
    subject: 'User',
    adminCard: {icon: 'mdi:history', title: 'Audit Log', description: 'Review all admin actions and recorded changes'}
  }
})
import {computed, onMounted, ref, watch, useTemplateRef} from 'vue'
import {useRouter} from 'vue-router'
import {useSearchFieldAction} from '@/composables/useSearchFieldAction'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {listAll} from '@/utils/listAll'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'
import {formatDateTime} from '@/utils/dateFormat'

const formatDate = (iso: string) => formatDateTime(iso, {seconds: true})

interface AuditLogEntry {
  id: string
  createdAt: string
  actorId?: string | null
  actorName?: string | null
  entityType: string
  entityId: string
  entityLabel?: string | null
  action: string
  field?: string | null
  oldValue?: string | null
  newValue?: string | null
}

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()
const router = useRouter()
const {checkStatus} = useAuth()

const logs = ref<AuditLogEntry[]>([])
const loading = ref(false)
const loadFailed = ref(false)
const page = ref(1)
const itemsPerPage = ref(25)

const filterEntityType = ref<string>('')
const filterAction = ref<string>('')
const filterSearch = ref<string>('')
const searchField = useTemplateRef<{ focus: () => void }>('searchField')
useSearchFieldAction(searchField)

const entityTypeValues = ['', 'Store', 'Comment', 'Tip', 'Profile', 'UserGroup', 'FeaturedCosplay', 'StoreTag', 'StoreTagCategory', 'TipTag', 'TipTagCategory']
const actionValues = ['', 'create', 'update', 'delete', 'soft_delete', 'publish', 'unpublish']
const entityTypes = computed(() => entityTypeValues.map(value => ({
  title: value ? t(`admin.audit.entityTypes.${value}`) : t('admin.audit.filter.all'),
  value,
})))
const actions = computed(() => actionValues.map(value => ({
  title: value ? t(`admin.audit.actions.${value}`) : t('admin.audit.filter.all'),
  value,
})))
const itemsPerPageOptions = [10, 25, 50, 100]

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.audit.title'), disabled: true}
]

onMounted(async () => {
  await checkStatus({background: true})
  if (!can('admin', 'User')) {
    await router.replace('/admin')
    return
  }
  await loadLogs()
})

async function loadLogs() {
  loading.value = true
  loadFailed.value = false
  try {
    // `useData()` already reports a failure (console, Sentry on production, toast); the page only has to say so.
    const {items, errors} = await listAll<AuditLogEntry>(nextToken =>
      (client as any).models.AuditLog.list({limit: 1000, nextToken}))
    logs.value = items.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    loadFailed.value = errors.length > 0
  } catch {
    loadFailed.value = true
  } finally {
    loading.value = false
  }
}

const filteredLogs = computed(() => logs.value.filter(log => {
  if (filterEntityType.value && log.entityType !== filterEntityType.value) return false
  if (filterAction.value && log.action !== filterAction.value) return false
  if (filterSearch.value) {
    const q = filterSearch.value.toLowerCase()
    return [
      log.actorName,
      log.actorId,
      log.entityLabel,
      log.entityId,
      log.field,
      log.oldValue,
      log.newValue,
    ].some(value => value?.toLowerCase().includes(q))
  }
  return true
}))

const pageCount = computed(() => Math.max(1, Math.ceil(filteredLogs.value.length / itemsPerPage.value)))
const paginatedLogs = computed(() => {
  const start = (page.value - 1) * itemsPerPage.value
  return filteredLogs.value.slice(start, start + itemsPerPage.value)
})

watch([filteredLogs, itemsPerPage], () => {
  if (page.value > pageCount.value) page.value = pageCount.value
  if (page.value < 1) page.value = 1
})


function actionColor(action: string) {
  switch (action) {
    case 'create':
    case 'publish':
      return 'success'
    case 'update':
      return 'primary'
    case 'delete':
      return 'error'
    case 'soft_delete':
    case 'unpublish':
      return 'warning'
    default:
      return 'default'
  }
}

/** The stored value as readable text: JSON is indented, anything else shown as it is. */
function pretty(value?: string | null) {
  if (!value) return ''
  try {
    return JSON.stringify(JSON.parse(value), null, 2)
  } catch {
    return value
  }
}

const detail = ref<AuditLogEntry | null>(null)

function formatEntityType(entityType: string) {
  return t(`admin.audit.entityTypes.${entityType}`)
}

function formatAction(action: string) {
  return t(`admin.audit.actions.${action}`)
}

function entityRoute(log: AuditLogEntry): string | null {
  switch (log.entityType) {
    case 'Store':
      return `/stores/${log.entityId}`
    case 'Comment':
      return null
    case 'Tip':
      return `/tips/${log.entityId}`
    case 'Profile':
      return log.entityLabel ? `/profile/@${log.entityLabel}` : null
    default:
      return null
  }
}

const showingStart = computed(() => filteredLogs.value.length === 0 ? 0 : (page.value - 1) * itemsPerPage.value + 1)
const showingEnd = computed(() => Math.min(page.value * itemsPerPage.value, filteredLogs.value.length))
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="flex items-center mb-6 gap-4">
      <h1 class="text-[28px] leading-9 font-heading font-bold">{{ t('admin.audit.title') }}</h1>
      <v-btn :aria-label="t('admin.audit.refresh')" :loading="loading" icon="mdi:refresh" variant="text" @click="loadLogs"/>
    </div>

    <v-row class="mb-4" density="compact">
      <v-col cols="12" md="3" sm="4">
        <BottomSheetSelect
            v-model="filterEntityType"
            :items="entityTypes"
            clearable
            density="compact"
            hide-details
            :label="t('admin.audit.filter.entityType')"
            item-title="title"
            item-value="value"
            variant="outlined"
        />
      </v-col>
      <v-col cols="12" md="3" sm="4">
        <BottomSheetSelect
            v-model="filterAction"
            :items="actions"
            clearable
            density="compact"
            hide-details
            :label="t('admin.audit.filter.action')"
            item-title="title"
            item-value="value"
            variant="outlined"
        />
      </v-col>
      <v-col cols="12" md="6" sm="4">
        <v-text-field
            ref="searchField"
            v-model="filterSearch"
            clearable
            density="compact"
            hide-details
            :label="t('admin.audit.searchLabel')"
            prepend-inner-icon="mdi:magnify"
            variant="outlined"
        />
      </v-col>
    </v-row>

    <v-alert v-if="loadFailed" class="mb-4" role="alert" type="error" variant="tonal">
      <div class="flex flex-wrap items-center gap-3">
        <span class="grow">{{ t('admin.audit.loadFailed') }}</span>
        <v-btn :loading="loading" size="small" @click="loadLogs">{{ t('admin.audit.retry') }}</v-btn>
      </div>
    </v-alert>

    <v-card :loading="loading" class="">
      <v-table density="compact" fixed-header height="600">
        <thead>
        <tr>
          <th style="width: 160px">{{ t('admin.audit.column.when') }}</th>
          <th style="width: 140px">{{ t('admin.audit.column.actor') }}</th>
          <th style="width: 100px">{{ t('admin.audit.column.type') }}</th>
          <th style="width: 200px">{{ t('admin.audit.column.entity') }}</th>
          <th style="width: 100px">{{ t('admin.audit.column.action') }}</th>
          <th style="width: 120px">{{ t('admin.audit.column.field') }}</th>
          <th>{{ t('admin.audit.column.oldValue') }}</th>
          <th>{{ t('admin.audit.column.newValue') }}</th>
        </tr>
        </thead>
        <tbody>
        <tr v-if="!loading && !loadFailed && paginatedLogs.length === 0">
          <td class="text-center text-medium-emphasis py-8" colspan="8">{{ t('admin.audit.noEntries') }}</td>
        </tr>
        <tr v-for="log in paginatedLogs" :key="log.id">
          <td class="text-xs whitespace-nowrap">{{ formatDate(log.createdAt) }}</td>
          <td>
            <router-link
                v-if="log.actorName && log.actorName !== 'unknown'"
                :to="`/profile/@${log.actorName}`"
                class="text-primary no-underline text-sm"
            >{{ log.actorName }}
            </router-link>
            <span v-else class="text-xs text-medium-emphasis">{{ log.actorId || '—' }}</span>
          </td>
          <td>
            <v-chip density="compact" size="small" variant="tonal">{{ formatEntityType(log.entityType) }}</v-chip>
          </td>
          <td>
            <component
                :is="entityRoute(log) ? 'router-link' : 'span'"
                :class="entityRoute(log) ? 'text-primary' : ''"
                :to="entityRoute(log) ?? undefined"
                class="no-underline text-sm"
            >{{ log.entityLabel || log.entityId }}
            </component>
          </td>
          <td>
            <v-chip :color="actionColor(log.action)" density="compact" size="small" variant="tonal">
              {{ formatAction(log.action) }}
            </v-chip>
          </td>
          <td class="text-sm text-medium-emphasis">{{ log.field || '—' }}</td>
          <td>
              <button v-if="log.oldValue" :aria-label="t('admin.audit.showValues')" class="text-xs truncate block text-left cursor-pointer" style="max-width: 220px" type="button" @click="detail = log">
                {{ log.oldValue }}
              </button>
            <span v-else class="text-medium-emphasis">—</span>
          </td>
          <td>
              <button v-if="log.newValue" :aria-label="t('admin.audit.showValues')" class="text-xs truncate block text-left cursor-pointer" style="max-width: 220px" type="button" @click="detail = log">
                {{ log.newValue }}
              </button>
            <span v-else class="text-medium-emphasis">—</span>
          </td>
        </tr>
        </tbody>
      </v-table>

      <v-card-text class="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <span class="text-xs text-medium-emphasis">
          {{
            t('admin.audit.paginationInfo', {
              start: showingStart,
              end: showingEnd,
              filtered: filteredLogs.length,
              total: logs.length
            })
          }}
        </span>

        <div class="flex items-center gap-4 flex-wrap justify-end">
          <BottomSheetSelect
              v-model="itemsPerPage"
              :items="itemsPerPageOptions"
              density="compact"
              hide-details
              :label="t('admin.audit.rowsPerPage')"
              style="max-width: 100px"
              variant="outlined"
          />
          <v-pagination
              v-model="page"
              :length="pageCount"
              :total-visible="5"
              density="compact"
          />
        </div>
      </v-card-text>
    </v-card>

    <!-- The whole old and new value of one entry, indented: for a publish this is the item before and after. -->
    <v-dialog :model-value="!!detail" max-width="1000" @update:model-value="detail = null">
      <v-card v-if="detail" class="p-6">
        <h2 class="m-0 mb-4 text-[22px] leading-7 font-heading">{{ detail.entityLabel || detail.entityId }}</h2>
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <section :aria-label="t('admin.audit.column.oldValue')">
            <h3 class="m-0 mb-2 text-base font-semibold">{{ t('admin.audit.column.oldValue') }}</h3>
            <pre class="m-0 max-h-[60vh] overflow-auto rounded-lg border border-line bg-background/40 p-3 text-xs whitespace-pre-wrap break-words">{{ pretty(detail.oldValue) || '—' }}</pre>
          </section>
          <section :aria-label="t('admin.audit.column.newValue')">
            <h3 class="m-0 mb-2 text-base font-semibold">{{ t('admin.audit.column.newValue') }}</h3>
            <pre class="m-0 max-h-[60vh] overflow-auto rounded-lg border border-line bg-background/40 p-3 text-xs whitespace-pre-wrap break-words">{{ pretty(detail.newValue) || '—' }}</pre>
          </section>
        </div>
        <div class="mt-4 flex justify-end">
          <v-btn @click="detail = null">{{ t('common.close.label') }}</v-btn>
        </div>
      </v-card>
    </v-dialog>
  </v-container>
</template>
