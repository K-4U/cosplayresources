<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {Can, useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import type {Schema} from '@amplify/data/resource'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()

const items = ref<Schema['Store']['type'][]>([])
const loading = ref(true)
const permission = {action: 'read', subject: 'Store'} as const
const permitted = computed(() => can(permission.action, permission.subject))

onMounted(async () => {
  if (!permitted.value) return
  try {
    const res = await client.models.Store.list()
    const byDate = (a: { createdAt?: string | null }, b: { createdAt?: string | null }) =>
        (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
    items.value = [...res.data].sort(byDate).slice(0, 5)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <v-col cols="12" md="4">
    <v-card class="tactile-card h-100 d-flex flex-column" elevation="0">
      <v-card-text class="pa-6 flex-grow-1">
        <div class="d-flex align-center ga-2 mb-4">
          <v-icon color="primary">mdi:store-outline</v-icon>
          <v-card-title class="pa-0 text-title-large font-weight-bold">{{ t('home.dashboard.recentStores') }}</v-card-title>
        </div>
        <template v-if="loading">
          <v-skeleton-loader v-for="i in 3" :key="`ss-${i}`" class="mb-3" type="list-item-two-line"/>
        </template>
        <template v-else-if="items.length">
          <v-list class="dashboard-list bg-transparent pa-0" role="presentation">
            <v-list-item
                v-for="store in items"
                :key="store.id"
                :subtitle="store.description ? store.description.slice(0, 60) + (store.description.length > 60 ? '…' : '') : undefined"
                :title="store.name ?? ''"
                :to="`/stores/${store.id}`"
                class="px-2 mb-1"
                rounded="lg"
            >
              <template #prepend>
                <v-icon color="primary" size="20">mdi:store</v-icon>
              </template>
            </v-list-item>
          </v-list>
        </template>
        <p v-else class="text-body-medium text-medium-emphasis font-italic">{{ t('home.dashboard.noStores') }}</p>
      </v-card-text>
      <v-card-actions class="px-6 pb-4">
        <v-btn :slim="false" append-icon="mdi:arrow-right" color="primary" to="/stores" variant="text">
          {{ t('home.exploreStores') }}
        </v-btn>
      </v-card-actions>
    </v-card>
    </v-col>
  </Can>
</template>

<style scoped>
.dashboard-list :deep(.v-list-item__prepend) {
  display: flex;
  inline-size: 1.75rem;
  justify-content: center;
  margin-inline-end: 0.75rem;
  min-inline-size: 1.75rem;
}
</style>
