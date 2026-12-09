<script lang="ts" setup>
import {storePath} from '@/utils/slugRoute'
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import WashiTape from '@/components/ui/WashiTape.vue'
import {Can, useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import {PUBLISHED_FILTER} from '@/drafts/published'
import {isClosedStore} from '@/modules/stores/utils/storeClosed'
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
    const res = await client.models.Store.list({filter: PUBLISHED_FILTER})
    const byDate = (a: { createdAt?: string | null }, b: { createdAt?: string | null }) =>
        (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
    // Recent stores are for discovering: closed ones stay out.
    items.value = res.data.filter(store => !isClosedStore(store)).sort(byDate).slice(0, 5)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <v-col cols="12" md="6" lg="4">
    <div class="group relative h-full">
    <WashiTape seed="dash-stores"/>
    <v-card class="h-full flex flex-col">
      <v-card-text class="p-6 grow">
        <div class="flex items-center gap-2 mb-4">
          <v-icon color="primary">mdi:store-outline</v-icon>
          <v-card-title class="p-0 text-[22px] leading-7 font-heading font-bold">{{ t('home.dashboard.recent.stores') }}</v-card-title>
        </div>
        <template v-if="loading">
          <v-skeleton-loader v-for="i in 3" :key="`ss-${i}`" class="mb-3" type="list-item-two-line"/>
        </template>
        <template v-else-if="items.length">
          <v-list class="bg-transparent p-0 [--v-list-prepend-gap:0px]" role="presentation">
            <v-list-item
                v-for="store in items"
                :key="store.id"
                :subtitle="store.description ? store.description.slice(0, 60) + (store.description.length > 60 ? '…' : '') : undefined"
                :title="store.name ?? ''"
                :to="storePath(store)"
                class="px-2 mb-1"
                rounded="lg"
            >
              <template #prepend>
                <span class="me-3 flex size-5 shrink-0 items-center justify-center">
                  <img
                      v-if="store.faviconUrl"
                      alt=""
                      :src="store.faviconUrl"
                      class="size-5 rounded-[2px] object-contain"
                      @error="($event.target as HTMLImageElement).style.display = 'none'"
                  />
                  <v-icon v-else color="primary" size="20">mdi:store</v-icon>
                </span>
              </template>
            </v-list-item>
          </v-list>
        </template>
        <p v-else class="text-sm text-medium-emphasis italic">{{ t('home.dashboard.empty.stores') }}</p>
      </v-card-text>
      <v-card-actions class="px-6 pb-4">
        <v-btn :slim="false" append-icon="mdi:arrow-right" color="primary" to="/stores">
          {{ t('home.exploreStores') }}
        </v-btn>
      </v-card-actions>
    </v-card>
    </div>
    </v-col>
  </Can>
</template>
