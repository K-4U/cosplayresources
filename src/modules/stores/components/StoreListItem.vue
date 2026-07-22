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
    :class="['tactile-card store-list-item', isFavourite ? 'store-favourite' : '']"
    :to="`/stores/${store.id}`"
    elevation="0"
    variant="flat"
  >
    <div class="d-flex align-stretch">
      <div class="store-vote-rail flex-shrink-0 d-flex flex-column align-center justify-center ga-2">
        <div class="d-flex flex-column align-center">
          <v-icon
              :color="(voteCount ?? 0) > 0 ? 'success' : (voteCount ?? 0) < 0 ? 'error' : 'medium-emphasis'"
              size="18"
          >mdi:arrow-up-bold</v-icon>
          <span
              :class="(voteCount ?? 0) > 0 ? 'text-success' : (voteCount ?? 0) < 0 ? 'text-error' : 'text-medium-emphasis'"
              class="text-title-small font-weight-black"
          >{{ voteCount ?? 0 }}</span>
        </div>
        <div class="d-flex flex-column align-center text-medium-emphasis">
          <v-icon size="15">mdi:comment-outline</v-icon>
          <span class="text-body-small">{{ commentCount ?? 0 }}</span>
        </div>
      </div>

      <div class="store-thumb flex-shrink-0">
        <v-img
          v-if="store.screenshotKey"
          :src="getAssetUrl(store.screenshotKey)"
          class="h-100 w-100"
          cover
        >
          <template #error>
            <div class="d-flex align-center justify-center fill-height">
              <v-icon color="primary" size="24">mdi:web</v-icon>
            </div>
          </template>
        </v-img>
        <div v-else class="d-flex align-center justify-center fill-height">
          <v-icon color="primary" size="24">mdi:web</v-icon>
        </div>
      </div>

      <div class="flex-grow-1 min-w-0 pa-5 d-flex flex-column justify-space-between">
        <div>
          <div class="d-flex align-center ga-2">
            <span class="font-weight-bold text-title-medium flex-grow-1">{{ store.name }}</span>
            <v-icon v-if="isFavourite" color="error" size="14">mdi:heart</v-icon>
            <v-spacer/>
            <span class="text-body-small text-medium-emphasis tip-updated-label">
              <RelativeDate :date="dateInfo.date" :prefix="dateInfo.prefix"/>
            </span>
          </div>
          <div v-if="store.url" class="d-flex align-center gap-1 mb-2">
            <img
              v-if="store.faviconUrl"
              :alt="store.name ?? ''"
              :src="store.faviconUrl"
              class="favicon-img"
              @error="($event.target as HTMLImageElement).style.display = 'none'"
            />
            <v-icon v-else color="medium-emphasis" size="13">mdi:web</v-icon>
            <span class="text-primary text-body-small">{{ store.url }}</span>
          </div>
          <div
              class="d-flex flex-wrap ga-2 text-body-small text-medium-emphasis mb-2"
          >
            <StorePriceRangeFact :store="store"/>
            <StoreShippingTimeFact :store="store"/>
            <StoreShipFromFact :store="store"/>
          </div>
          <p v-if="store.description" class="text-medium-emphasis text-body-medium store-desc-clamp">
            {{ store.description }}
          </p>
        </div>

        <div class="d-flex flex-wrap align-end ga-2 mt-2">
          <div v-if="storeTagEntries().length" class="d-flex flex-wrap ga-1 flex-grow-1">
            <v-chip
              v-for="tag in storeTagEntries()"
              :key="tag.id"
              :color="tag.meta?.color || undefined"
              size="x-small"
              variant="tonal"
            >{{ tag.meta?.name }}</v-chip>
          </div>
          <v-spacer v-else/>
          <v-btn
            v-if="store.url"
            :href="store.url"
            append-icon="mdi:open-in-new"
            class="flex-shrink-0"
            color="primary"
            size="small"
            target="_blank"
            variant="tonal"
            @click.stop
          >
            {{ t('stores.visitStore') }}
          </v-btn>
        </div>
      </div>
    </div>
  </v-card>
</template>

<style scoped>
.store-desc-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.store-thumb {
  width: 180px;
  min-height: 120px;
  background: rgba(var(--v-theme-primary), 0.08);
  overflow: hidden;
  flex-shrink: 0;
}

.store-vote-rail {
  width: 64px;
  min-height: 120px;
  padding-block: 12px;
  border-right: 1px solid rgba(var(--v-border-color), 0.15);
  border-radius: 12px 0 0 12px;
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.tip-updated-label {
  white-space: nowrap;
}

.store-list-item {
  transition: transform 0.15s ease;
  overflow: hidden;
}

.store-list-item:hover {
  transform: translateX(4px);
}

.store-favourite {
  border: 1px solid rgba(var(--v-theme-error), 0.35) !important;
}

.favicon-img {
  width: 13px;
  height: 13px;
  object-fit: contain;
  border-radius: 2px;
  flex-shrink: 0;
}
</style>
