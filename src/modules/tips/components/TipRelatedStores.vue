<script lang="ts" setup>
import {onMounted, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'

const props = defineProps<{ materials: string[] }>()

const {t} = useI18n()
const client = useData()
const router = useRouter()

type Store = Schema['Store']['type']

const stores = ref<Store[]>([])
const loading = ref(false)

function hostname(url: string | null | undefined): string {
  try {
    return url ? new URL(url).hostname : ''
  } catch (err) {
    captureHandledError(err, {context: 'TipRelatedStores.urlParse'})
    return url ?? ''
  }
}

async function fetchRelatedStores() {
  if (!props.materials.length) {
    stores.value = []
    return
  }
  loading.value = true
  try {
    const {data: mappings} = await client.models.MaterialMapping.list({})

    const materialSet = new Set(props.materials.map(m => m.toLowerCase()))
    const tagIds = [...new Set(
        (mappings ?? [])
            .filter(m => m.tagId && materialSet.has(m.materialName.toLowerCase()))
            .map(m => m.tagId!),
    )]

    if (!tagIds.length) {
      stores.value = []
      return
    }

    const orFilter = tagIds.map(id => ({tagIds: {contains: id}}))
    const {data} = await client.models.Store.list({
      filter: (orFilter.length === 1 ? orFilter[0] : {or: orFilter}) as any,
    })
    stores.value = data ?? []
  } catch (err) {
    captureHandledError(err, {context: 'TipRelatedStores.fetchStore'})
    console.error('Failed to load related stores:', err)
  } finally {
    loading.value = false
  }
}

watch(() => props.materials, fetchRelatedStores, {deep: true})
onMounted(fetchRelatedStores)
</script>

<template>
  <v-card v-if="loading || stores.length > 0" class="tactile-card" elevation="0">
    <v-card-title class="d-flex align-center ga-2 pa-4 pb-2 text-body-medium font-weight-bold">
      <v-icon color="primary" size="18">mdi:store-outline</v-icon>
      {{ t('tips.relatedStores') }}
    </v-card-title>

    <v-progress-linear v-if="loading" indeterminate/>

    <v-list v-else density="compact" nav>
      <v-list-item
          v-for="store in stores"
          :key="store.id"
          class="px-3"
          rounded="lg"
          style="cursor: pointer"
          @click="router.push(`/stores/${store.id}`)"
      >
        <template #prepend>
          <img
              v-if="store.faviconUrl"
              :alt="store.name ?? ''"
              :src="store.faviconUrl"
              class="favicon mr-2"
              @error="($event.target as HTMLImageElement).style.display = 'none'"
          />
          <v-icon v-else color="medium-emphasis" size="16">mdi:web</v-icon>
        </template>

        <v-list-item-title class="text-body-medium font-weight-medium">{{ store.name }}</v-list-item-title>
        <v-list-item-subtitle v-if="store.url" class="text-body-small text-primary">
          {{ hostname(store.url) }}
        </v-list-item-subtitle>

        <template #append>
          <v-btn
              v-if="store.url"
              :href="store.url"
              color="medium-emphasis"
              icon="mdi:open-in-new"
              size="x-small"
              target="_blank"
              variant="text"
              @click.stop
          />
        </template>
      </v-list-item>
    </v-list>
  </v-card>
</template>

<style scoped>
.favicon {
  width: 16px;
  height: 16px;
  object-fit: contain;
  border-radius: 2px;
  flex-shrink: 0;
}
</style>
