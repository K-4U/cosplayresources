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
    :class="['h-full flex flex-col transition-[translate,box-shadow] duration-200 hover:-translate-y-1', isFavourite ? 'border-error/35!' : '']"
    :to="`/stores/${store.id}`"
    variant="flat"
  >
    <v-img
      v-if="store.screenshotKey"
      :src="getAssetUrl(store.screenshotKey)"
      aspect-ratio="16/9"
      class="shrink-0 rounded-none"
      cover
    >
      <template #placeholder>
        <div class="flex items-center justify-center h-full">
          <v-progress-circular color="primary" indeterminate size="24"/>
        </div>
      </template>
      <template #error>
        <div class="flex h-35 shrink-0 items-center justify-center bg-primary/6">
          <v-icon color="primary" size="28">mdi:web</v-icon>
        </div>
      </template>
    </v-img>
    <div v-else class="flex h-35 shrink-0 items-center justify-center bg-primary/6">
      <v-icon color="primary" size="28">mdi:web</v-icon>
    </div>

    <v-card-item class="p-4 pb-2">
      <v-card-title class="flex items-center gap-2 font-bold text-base">
        <img
          v-if="store.faviconUrl"
          :alt="store.name ?? ''"
          :src="store.faviconUrl"
          class="size-4 shrink-0 rounded-[2px] object-contain"
          @error="($event.target as HTMLImageElement).style.display = 'none'"
        />
        <span class="grow truncate">{{ store.name }}</span>
        <v-icon v-if="isFavourite" color="error" size="16">mdi:heart</v-icon>
      </v-card-title>
      <v-card-subtitle class="text-primary text-xs">{{ store.url }}</v-card-subtitle>
    </v-card-item>

    <v-card-text class="p-4 pt-0 grow">
      <div class="flex flex-wrap gap-2 text-xs text-medium-emphasis mb-2">
        <StorePriceRangeFact :store="store"/>
        <StoreShippingTimeFact :store="store"/>
        <StoreShipFromFact :store="store"/>
      </div>
      <p class="text-medium-emphasis text-sm line-clamp-2">{{ store.description || t('common.noDescription') }}</p>
      <div v-if="storeTagEntries().length" class="flex flex-wrap gap-1 mt-2">
        <v-chip
          v-for="tag in storeTagEntries()"
          :key="tag.id"
          :color="tag.meta?.color || undefined"
          size="x-small"
          variant="tonal"
        >{{ tag.meta?.name }}</v-chip>
      </div>
    </v-card-text>

    <v-card-actions class="p-4 pt-0 gap-3">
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
    <div class="px-4 pb-3 text-xs text-medium-emphasis">
      <RelativeDate :date="dateInfo.date" :prefix="dateInfo.prefix"/>
    </div>
  </v-card>
</template>
