<script setup lang="ts">
import {storePath} from '@/utils/slugRoute'
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import RelatedItemsCard from '@/components/ui/RelatedItemsCard.vue'
import {useAlternativeStores} from '@/modules/stores/composables/useAlternativeStores'

const props = defineProps<{
  store: Schema['Store']['type']
  /** The materials of `store`; other stores are matched on these. */
  tags: Schema['StoreTag']['type'][]
}>()

const {t} = useI18n()
const {alternatives} = useAlternativeStores(() => props.store, () => props.tags)

const items = computed(() => alternatives.value.map(({store, sharedMaterials}) => ({
  id: store.id,
  to: storePath(store),
  title: store.name ?? '',
  subtitle: [sharedMaterials.join(', ')],
  faviconUrl: store.faviconUrl,
  fallbackIcon: 'mdi:web',
})))
</script>

<template>
  <RelatedItemsCard
      :empty-text="t('stores.alternatives.empty')"
      :heading="t('stores.alternatives.heading')"
      :items="items"
      :view-all-label="t('stores.view.all.stores')"
      icon="mdi:storefront-outline"
      icon-color="secondary"
      view-all-to="/stores"
  />
</template>
