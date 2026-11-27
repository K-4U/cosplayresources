<script setup lang="ts">
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import {useAlternativeStores} from '@/modules/stores/composables/useAlternativeStores'

const props = defineProps<{
  store: Schema['Store']['type']
  /** The materials of `store`; other stores are matched on these. */
  tags: Schema['StoreTag']['type'][]
}>()

const {t} = useI18n()
const {alternatives} = useAlternativeStores(() => props.store, () => props.tags)
</script>

<template>
  <v-card class="p-6">
    <h3 class="m-0 mb-4 flex items-center gap-2 text-lg font-heading font-bold">
      <v-icon color="secondary" size="20">mdi:storefront-outline</v-icon>
      {{ t('stores.alternativesHeading') }}
    </h3>

    <p v-if="!alternatives.length" class="m-0 text-xs text-medium-emphasis">{{ t('stores.alternativesEmpty') }}</p>

    <ul v-else class="m-0 flex list-none flex-col gap-3 p-0">
      <li v-for="alternative in alternatives" :key="alternative.store.id">
        <router-link
            :to="`/stores/${alternative.store.id}`"
            class="group flex items-center justify-between gap-3 rounded-lg border border-line bg-background/40 p-3.5 text-on-surface no-underline hover:border-line-strong hover:bg-background/70"
        >
          <div class="min-w-0">
            <p class="m-0 truncate text-xs font-semibold group-hover:text-primary">{{ alternative.store.name }}</p>
            <p class="m-0 mt-0.5 truncate text-[11px] text-medium-emphasis">{{ alternative.sharedMaterials.join(', ') }}</p>
          </div>
          <v-icon class="text-medium-emphasis group-hover:text-primary" size="18">mdi:chevron-right</v-icon>
        </router-link>
      </li>
    </ul>

    <div class="mt-4 border-t border-line pt-3">
      <router-link class="flex items-center justify-between text-xs font-semibold text-primary no-underline hover:underline" to="/stores">
        {{ t('stores.viewAllStores') }}
        <v-icon size="16">mdi:arrow-right</v-icon>
      </router-link>
    </div>
  </v-card>
</template>
