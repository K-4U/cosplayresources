<script lang="ts" setup>
definePage({
  meta: {
    action: 'admin',
    subject: 'User',
    adminCard: {icon: 'mdi:history', title: 'Audit Log', description: 'Review all admin actions and recorded changes'}
  }
})
import {computed, onMounted, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {captureHandledError} from '@/plugins/sentry'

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
const page = ref(1)
const itemsPerPage = ref(25)

const filterEntityType = ref<string>('')
const filterAction = ref<string>('')
const filterSearch = ref<string>('')

const entityTypeValues = ['', 'Store', 'Comment', 'Tip', 'Profile', 'UserGroup', 'FeaturedCosplay']
const actionValues = ['', 'create', 'update', 'delete', 'soft_delete']
const entityTypes = computed(() => entityTypeValues.map(value => ({
  title: value ? t(`admin.audit.entityTypes.${value}`) : t('admin.audit.filterAll'),
  value,
})))
const actions = computed(() => actionValues.map(value => ({
  title: value ? t(`admin.audit.actions.${value}`) : t('admin.audit.filterAll'),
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
  try {
    const {data} = await (client as any).models.AuditLog.list({authMode: 'userPool'})
    logs.value = [...(data ?? [])].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  } catch (err) {
    captureHandledError(err, { context: 'AuditLogAdmin.load' })
    console.error('Failed to load audit logs:', err)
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

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  })
}

function actionColor(action: string) {
  switch (action) {
    case 'create':
      return 'success'
    case 'update':
      return 'primary'
    case 'delete':
      return 'error'
    case 'soft_delete':
      return 'warning'
    default:
      return 'default'
  }
}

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
  <v-container fluid>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="d-flex align-center mb-6 gap-4">
      <h1 class="text-headline-medium font-weight-bold">{{ t('admin.audit.title') }}</h1>
      <v-btn :loading="loading" icon="mdi:refresh" variant="text" @click="loadLogs"/>
    </div>

    <v-row class="mb-4" dense>
      <v-col cols="12" md="3" sm="4">
        <v-select
            v-model="filterEntityType"
            :items="entityTypes"
            clearable
            density="compact"
            hide-details
            :label="t('admin.audit.filterEntityType')"
            item-title="title"
            item-value="value"
            variant="outlined"
        />
      </v-col>
      <v-col cols="12" md="3" sm="4">
        <v-select
            v-model="filterAction"
            :items="actions"
            clearable
            density="compact"
            hide-details
            :label="t('admin.audit.filterAction')"
            item-title="title"
            item-value="value"
            variant="outlined"
        />
      </v-col>
      <v-col cols="12" md="6" sm="4">
        <v-text-field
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

    <v-card :loading="loading" class="tactile-card" elevation="0">
      <v-table density="compact" fixed-header height="600">
        <thead>
        <tr>
          <th style="width: 160px">{{ t('admin.audit.columnWhen') }}</th>
          <th style="width: 140px">{{ t('admin.audit.columnActor') }}</th>
          <th style="width: 100px">{{ t('admin.audit.columnType') }}</th>
          <th style="width: 200px">{{ t('admin.audit.columnEntity') }}</th>
          <th style="width: 100px">{{ t('admin.audit.columnAction') }}</th>
          <th style="width: 120px">{{ t('admin.audit.columnField') }}</th>
          <th>{{ t('admin.audit.columnOldValue') }}</th>
          <th>{{ t('admin.audit.columnNewValue') }}</th>
        </tr>
        </thead>
        <tbody>
        <tr v-if="!loading && paginatedLogs.length === 0">
          <td class="text-center text-medium-emphasis py-8" colspan="8">{{ t('admin.audit.noEntries') }}</td>
        </tr>
        <tr v-for="log in paginatedLogs" :key="log.id">
          <td class="text-body-small text-no-wrap">{{ formatDate(log.createdAt) }}</td>
          <td>
            <router-link
                v-if="log.actorName && log.actorName !== 'unknown'"
                :to="`/profile/@${log.actorName}`"
                class="text-primary text-decoration-none text-body-medium"
            >{{ log.actorName }}
            </router-link>
            <span v-else class="text-body-small text-medium-emphasis">{{ log.actorId || '—' }}</span>
          </td>
          <td>
            <v-chip density="compact" size="small" variant="tonal">{{ formatEntityType(log.entityType) }}</v-chip>
          </td>
          <td>
            <component
                :is="entityRoute(log) ? 'router-link' : 'span'"
                :class="entityRoute(log) ? 'text-primary' : ''"
                :to="entityRoute(log) ?? undefined"
                class="text-decoration-none text-body-medium"
            >{{ log.entityLabel || log.entityId }}
            </component>
          </td>
          <td>
            <v-chip :color="actionColor(log.action)" density="compact" size="small" variant="tonal">
              {{ formatAction(log.action) }}
            </v-chip>
          </td>
          <td class="text-body-medium text-medium-emphasis">{{ log.field || '—' }}</td>
          <td>
              <span v-if="log.oldValue" class="text-body-small text-truncate d-block" style="max-width: 220px">
                {{ log.oldValue }}
              </span>
            <span v-else class="text-medium-emphasis">—</span>
          </td>
          <td>
              <span v-if="log.newValue" class="text-body-small text-truncate d-block" style="max-width: 220px">
                {{ log.newValue }}
              </span>
            <span v-else class="text-medium-emphasis">—</span>
          </td>
        </tr>
        </tbody>
      </v-table>

      <v-card-text class="d-flex flex-column flex-md-row align-md-center justify-space-between gap-4">
        <span class="text-body-small text-medium-emphasis">
          {{
            t('admin.audit.paginationInfo', {
              start: showingStart,
              end: showingEnd,
              filtered: filteredLogs.length,
              total: logs.length
            })
          }}
        </span>

        <div class="d-flex align-center gap-4 flex-wrap justify-end">
          <v-select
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
  </v-container>
</template>
