<script lang="ts" setup>
import {computed, onMounted, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useData} from '../../composables/useData'
import {useAuth} from '../../modules/auth/composables/useAuth'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'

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
const client = useData()
const router = useRouter()
const {isAdmin, isModerator, checkStatus} = useAuth()

const logs = ref<AuditLogEntry[]>([])
const loading = ref(false)
const page = ref(1)
const itemsPerPage = ref(25)

const filterEntityType = ref<string>('')
const filterAction = ref<string>('')
const filterSearch = ref<string>('')

const entityTypes = ['', 'Store', 'Comment', 'Tip', 'Profile', 'UserGroup']
const actions = ['', 'create', 'update', 'delete', 'soft_delete']
const itemsPerPageOptions = [10, 25, 50, 100]

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: 'Audit Log', disabled: true}
]

onMounted(async () => {
  await checkStatus({background: true})
  if (!isAdmin.value && !isModerator.value) {
    await router.replace('/admin')
    return
  }
  await loadLogs()
})

async function loadLogs() {
  loading.value = true
  try {
    const {data} = await (client as any).models.AuditLog.list({}, {authMode: 'userPool'})
    logs.value = [...(data ?? [])].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  } catch (err) {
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
      <h1 class="text-h4 font-weight-bold">Audit Log</h1>
      <v-btn :loading="loading" icon="mdi-refresh" variant="text" @click="loadLogs"/>
    </div>

    <v-row class="mb-4" dense>
      <v-col cols="12" md="3" sm="4">
        <v-select
            v-model="filterEntityType"
            :items="entityTypes"
            clearable
            density="compact"
            hide-details
            label="Entity type"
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
            label="Action"
            variant="outlined"
        />
      </v-col>
      <v-col cols="12" md="6" sm="4">
        <v-text-field
            v-model="filterSearch"
            clearable
            density="compact"
            hide-details
            label="Search actor, entity, value…"
            prepend-inner-icon="mdi-magnify"
            variant="outlined"
        />
      </v-col>
    </v-row>

    <v-card :loading="loading" class="glass-card" elevation="0">
      <v-table density="compact" fixed-header height="600">
        <thead>
        <tr>
          <th style="width: 160px">When</th>
          <th style="width: 140px">Actor</th>
          <th style="width: 100px">Type</th>
          <th style="width: 200px">Entity</th>
          <th style="width: 100px">Action</th>
          <th style="width: 120px">Field</th>
          <th>Old value</th>
          <th>New value</th>
        </tr>
        </thead>
        <tbody>
        <tr v-if="!loading && paginatedLogs.length === 0">
          <td class="text-center text-medium-emphasis py-8" colspan="8">No audit entries found</td>
        </tr>
        <tr v-for="log in paginatedLogs" :key="log.id">
          <td class="text-caption text-no-wrap">{{ formatDate(log.createdAt) }}</td>
          <td>
            <router-link
                v-if="log.actorName && log.actorName !== 'unknown'"
                :to="`/profile/@${log.actorName}`"
                class="text-primary text-decoration-none text-body-2"
            >{{ log.actorName }}
            </router-link>
            <span v-else class="text-caption text-medium-emphasis">{{ log.actorId || '—' }}</span>
          </td>
          <td>
            <v-chip density="compact" size="small" variant="tonal">{{ log.entityType }}</v-chip>
          </td>
          <td>
            <component
                :is="entityRoute(log) ? 'router-link' : 'span'"
                :class="entityRoute(log) ? 'text-primary' : ''"
                :to="entityRoute(log) ?? undefined"
                class="text-decoration-none text-body-2"
            >{{ log.entityLabel || log.entityId }}
            </component>
          </td>
          <td>
            <v-chip :color="actionColor(log.action)" density="compact" size="small" variant="tonal">
              {{ log.action }}
            </v-chip>
          </td>
          <td class="text-body-2 text-medium-emphasis">{{ log.field || '—' }}</td>
          <td>
              <span v-if="log.oldValue" class="text-caption text-truncate d-block" style="max-width: 220px">
                {{ log.oldValue }}
              </span>
            <span v-else class="text-medium-emphasis">—</span>
          </td>
          <td>
              <span v-if="log.newValue" class="text-caption text-truncate d-block" style="max-width: 220px">
                {{ log.newValue }}
              </span>
            <span v-else class="text-medium-emphasis">—</span>
          </td>
        </tr>
        </tbody>
      </v-table>

      <v-card-text class="d-flex flex-column flex-md-row align-md-center justify-space-between gap-4">
        <span class="text-caption text-medium-emphasis">
          Showing {{ showingStart }}-{{ showingEnd }} of {{ filteredLogs.length }} filtered entries ({{ logs.length }} total)
        </span>

        <div class="d-flex align-center gap-4 flex-wrap justify-end">
          <v-select
              v-model="itemsPerPage"
              :items="itemsPerPageOptions"
              density="compact"
              hide-details
              label="Rows"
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
