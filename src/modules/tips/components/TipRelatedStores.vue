<script lang="ts" setup>
import {storePath} from '@/utils/slugRoute'
import {computed, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import RelatedItemsCard from '@/components/ui/RelatedItemsCard.vue'
import {useData} from '@/composables/useData'
import {PUBLISHED_FILTER} from '@/drafts/published'
import {captureHandledError} from '@/plugins/sentry'

const props = defineProps<{ materials: string[] }>()

const {t} = useI18n()
const client = useData()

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

const items = computed(() => stores.value.map(store => ({
  id: store.id,
  to: storePath(store),
  title: store.name ?? '',
  subtitle: hostname(store.url),
  faviconUrl: store.faviconUrl,
  fallbackIcon: 'mdi:web',
})))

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
      filter: {and: [PUBLISHED_FILTER, orFilter.length === 1 ? orFilter[0] : {or: orFilter}]} as any,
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
  <RelatedItemsCard
      v-if="loading || items.length > 0"
      :heading="t('tips.relatedStores')"
      :items="items"
      :loading="loading"
      :view-all-label="t('tips.viewAllStores')"
      icon="mdi:store-outline"
      view-all-to="/stores"
  />
</template>
