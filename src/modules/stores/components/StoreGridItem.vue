<script setup lang="ts">
import type {Schema} from '@amplify/data/resource'
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import {getAssetUrl} from '@/utils/assetUrl'
import {wasEdited} from '@/utils/dateFormat'
import StorePriceRangeFact from '@/modules/stores/components/StorePriceRangeFact.vue'
import StoreShippingTimeFact from '@/modules/stores/components/StoreShippingTimeFact.vue'
import StoreShipFromFact from '@/modules/stores/components/StoreShipFromFact.vue'

export type StoreTagLookup = Map<string, {name: string; color?: string | null}>

type Store = Schema['Store']['type'] & {
  tagIds?: string[] | null
}

const {t} = useI18n()

const props = defineProps<{
  store: Store
  voteCount?: number
  commentCount?: number
  tagLookup?: StoreTagLookup
  isFavourite?: boolean
}>()

const dateInfo = computed(() => wasEdited(props.store.createdAt, props.store.updatedAt)
    ? {prefix: t('common.updated'), date: props.store.updatedAt}
    : {prefix: t('common.added'), date: props.store.createdAt})

function storeTagEntries() {
  return (props.store.tagIds ?? [])
    .filter((tagId): tagId is string => Boolean(tagId))
    .map(tagId => ({id: tagId, meta: props.tagLookup?.get(tagId)}))
    .filter(entry => Boolean(entry.meta))
}
</script>

<template>
  <v-card
    :class="['tactile-card h-100 d-flex flex-column store-card', isFavourite ? 'store-favourite' : '']"
    :to="`/stores/${store.id}`"
    elevation="0"
    variant="flat"
  >
    <v-img
      v-if="store.screenshotKey"
      :src="getAssetUrl(store.screenshotKey)"
      aspect-ratio="16/9"
      class="store-screenshot"
      cover
    >
      <template #placeholder>
        <div class="d-flex align-center justify-center fill-height">
          <v-progress-circular color="primary" indeterminate size="24"/>
        </div>
      </template>
      <template #error>
        <div class="screenshot-placeholder d-flex align-center justify-center">
          <v-icon color="primary" size="28">mdi:web</v-icon>
        </div>
      </template>
    </v-img>
    <div v-else class="screenshot-placeholder d-flex align-center justify-center">
      <v-icon color="primary" size="28">mdi:web</v-icon>
    </div>

    <v-card-item class="pa-4 pb-2">
      <v-card-title class="d-flex align-center ga-2 font-weight-bold text-body-large">
        <img
          v-if="store.faviconUrl"
          :alt="store.name ?? ''"
          :src="store.faviconUrl"
          class="favicon-img"
          @error="($event.target as HTMLImageElement).style.display = 'none'"
        />
        <span class="flex-grow-1 text-truncate">{{ store.name }}</span>
        <v-icon v-if="isFavourite" color="error" size="16">mdi:heart</v-icon>
      </v-card-title>
      <v-card-subtitle class="text-primary text-body-small">{{ store.url }}</v-card-subtitle>
    </v-card-item>

    <v-card-text class="pa-4 pt-0 flex-grow-1">
      <div class="d-flex flex-wrap ga-2 text-body-small text-medium-emphasis mb-2">
        <StorePriceRangeFact :store="store"/>
        <StoreShippingTimeFact :store="store"/>
        <StoreShipFromFact :store="store"/>
      </div>
      <p class="text-medium-emphasis text-body-medium store-desc-clamp">{{ store.description || t('common.noDescription') }}</p>
      <div v-if="storeTagEntries().length" class="d-flex flex-wrap ga-1 mt-2">
        <v-chip
          v-for="tag in storeTagEntries()"
          :key="tag.id"
          :color="tag.meta?.color || undefined"
          size="x-small"
          variant="tonal"
        >{{ tag.meta?.name }}</v-chip>
      </div>
    </v-card-text>

    <v-card-actions class="pa-4 pt-0 gap-3">
      <v-chip
        :color="(voteCount ?? 0) > 0 ? 'success' : (voteCount ?? 0) < 0 ? 'error' : undefined"
        density="comfortable"
        size="small"
        variant="tonal"
      >
        <template #prepend>
          <v-icon size="13" style="margin-inline-end: 5px">mdi:arrow-up-bold</v-icon>
        </template>
        {{ voteCount ?? 0 }}
      </v-chip>
      <v-chip density="comfortable" size="small" variant="tonal">
        <template #prepend>
          <v-icon size="13" style="margin-inline-end: 5px; vertical-align: middle">mdi:comment-outline</v-icon>
        </template>
        {{ commentCount ?? 0 }}
      </v-chip>
      <v-spacer/>
      <v-btn
        v-if="store.url"
        :href="store.url || undefined"
        color="medium-emphasis"
        icon="mdi:open-in-new"
        size="small"
        target="_blank"
        variant="text"
        @click.stop
      />
    </v-card-actions>
    <div class="px-4 pb-3 text-body-small text-medium-emphasis">
      <RelativeDate :date="dateInfo.date" :prefix="dateInfo.prefix"/>
    </div>
  </v-card>
</template>

<style scoped>
.store-screenshot {
  border-radius: 0;
  flex-shrink: 0;
}

.screenshot-placeholder {
  height: 140px;
  background: rgba(var(--v-theme-primary), 0.06);
  flex-shrink: 0;
}

.store-desc-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.store-card {
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.store-card:hover {
  transform: translateY(-4px);
}

.store-favourite {
  border: 1px solid rgba(var(--v-theme-error), 0.35) !important;
}

.favicon-img {
  width: 16px;
  height: 16px;
  object-fit: contain;
  border-radius: 2px;
  flex-shrink: 0;
}
</style>
