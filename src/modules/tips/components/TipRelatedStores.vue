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
const materialsByTagId = ref(new Map<string, string[]>())

function matchedMaterials(store: Store): string[] {
  const matched = new Set<string>()
  for (const tagId of store.tagIds ?? []) {
    for (const material of materialsByTagId.value.get(tagId ?? '') ?? []) matched.add(material)
  }
  return [...matched]
}

const items = computed(() => stores.value.map(store => ({
  id: store.id,
  to: storePath(store),
  title: store.name ?? '',
  subtitle: [matchedMaterials(store).join(', ')],
  faviconUrl: store.faviconUrl,
  fallbackIcon: 'mdi:web',
})))

async function fetchRelatedStores() {
  if (!props.materials.length) {
    stores.value = []
    materialsByTagId.value = new Map()
    return
  }
  loading.value = true
  try {
    const {data: mappings} = await client.models.MaterialMapping.list({})

    const displayNames = new Map(props.materials.map(m => [m.toLowerCase(), m]))
    const byTagId = new Map<string, string[]>()
    for (const m of mappings ?? []) {
      const name = displayNames.get(m.materialName.toLowerCase())
      if (!m.tagId || !name) continue
      const names = byTagId.get(m.tagId) ?? []
      if (!names.includes(name)) names.push(name)
      byTagId.set(m.tagId, names)
    }
    materialsByTagId.value = byTagId
    const tagIds = [...byTagId.keys()]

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
      :heading="t('tips.related.stores')"
      :items="items"
      :loading="loading"
      :view-all-label="t('tips.view.all.stores')"
      icon="mdi:store-outline"
      view-all-to="/stores"
  />
</template>
