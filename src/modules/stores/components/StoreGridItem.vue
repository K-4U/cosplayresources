<script setup lang="ts">
import {storePath} from '@/utils/slugRoute'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import FactPills from '@/components/ui/FactPills.vue'
import StoreClosedPill from '@/modules/stores/components/StoreClosedPill.vue'
import StoreNearMeFact from '@/modules/stores/components/StoreNearMeFact.vue'
import type {LocationRecord} from '@/modules/stores/composables/useStoreLocations'
import WashiTape from '@/components/ui/WashiTape.vue'
import {getAssetUrl} from '@/utils/assetUrl'
import StorePriceRangeFact from '@/modules/stores/components/StorePriceRangeFact.vue'
import StoreShippingTimeFact from '@/modules/stores/components/StoreShippingTimeFact.vue'
import StoreShipFromFact from '@/modules/stores/components/StoreShipFromFact.vue'
import {isClosedStore} from '@/modules/stores/utils/storeClosed'

export type StoreTagLookup = Map<string, {name: string; color?: string | null}>

type Store = Schema['Store']['type'] & {
  /** Never published: comes from a Draft and opens in the editor. */
  draftOnly?: boolean
  tagIds?: string[] | null
}

const {t} = useI18n()

const props = defineProps<{
  store: Store
  voteCount?: number
  /** The signed-in user's own vote on this item: 1 up, -1 down, undefined when not voted. */
  myVote?: number
  commentCount?: number
  tagLookup?: StoreTagLookup
  isFavourite?: boolean
  /** The approved shops of this store, for the "near me" pill. */
  locations?: LocationRecord[]
  /** An unpublished store of the signed-in user: dashed warning look, opens in the editor when never published. */
  draft?: boolean
  /** Leaves the votes and comments out, for places that do not load them (a 0 would be wrong). */
  hideCounts?: boolean
}>()

function storeTagEntries() {
  return (props.store.tagIds ?? [])
    .filter((tagId): tagId is string => Boolean(tagId))
    .map(tagId => ({id: tagId, meta: props.tagLookup?.get(tagId)}))
    .filter(entry => Boolean(entry.meta))
}
</script>

<template>
  <!-- Tape sits outside the card: v-card clips its overflow, so tape inside it would be cut in half. -->
  <div class="group relative h-full transition-transform duration-200 hover:-translate-y-1">
    <WashiTape :label="draft ? t('drafts.draft') : undefined" :seed="store.id"/>
    <v-card
      :class="['flex h-full flex-col transition-shadow duration-200 group-hover:shadow-paper-lifted', draft ? 'bg-[color-mix(in_srgb,rgb(var(--v-theme-warning))_6%,rgb(var(--v-theme-card)))]! border-dashed! border-warning/55!' : '', isFavourite ? 'border-error/35!' : '']"
      :to="store.draftOnly ? `${storePath(store)}/edit` : storePath(store)"
      variant="flat"
    >
      <v-img
        v-if="store.screenshotKey"
        :src="getAssetUrl(store.screenshotKey)"
        class="shrink-0 rounded-none border-b border-line"
        cover
        height="160"
      >
        <template #placeholder>
          <div class="flex items-center justify-center h-full">
            <v-progress-circular color="primary" indeterminate size="24"/>
          </div>
        </template>
        <template #error>
          <div class="flex h-40 shrink-0 items-center justify-center bg-primary/6">
            <v-icon color="primary" size="28">{{ store.url ? 'mdi:web' : 'mdi:storefront-outline' }}</v-icon>
          </div>
        </template>
      </v-img>
      <div v-else class="flex h-40 shrink-0 items-center justify-center border-b border-line bg-primary/6">
        <v-icon color="primary" size="28">{{ store.url ? 'mdi:web' : 'mdi:storefront-outline' }}</v-icon>
      </div>

      <div class="flex grow flex-col gap-3 p-4">
        <div>
          <div class="flex items-center gap-2">
            <img
              v-if="store.faviconUrl"
              :alt="store.name ?? ''"
              :src="store.faviconUrl"
              class="size-4 shrink-0 rounded-sm object-contain"
              @error="($event.target as HTMLImageElement).style.display = 'none'"
            />
            <h3 class="m-0 min-w-0 grow truncate text-base leading-tight font-heading font-bold">{{ store.name || t('drafts.untitled') }}</h3>
            <StoreClosedPill v-if="isClosedStore(store)" class="shrink-0"/>
            <v-icon v-if="isFavourite" color="error" size="16">mdi:heart</v-icon>
          </div>
          <p v-if="store.url" class="mt-1 mb-0 truncate text-xs font-medium text-primary">{{ store.url }}</p>
        </div>

        <FactPills>
          <StorePriceRangeFact :store="store"/>
          <StoreShippingTimeFact :store="store"/>
          <StoreShipFromFact :store="store"/>
          <StoreNearMeFact :locations="isClosedStore(store) ? undefined : locations"/>
        </FactPills>

        <p class="m-0 line-clamp-3 text-sm text-medium-emphasis">{{ store.description || t('common.noDescription') }}</p>

        <div v-if="storeTagEntries().length" class="flex flex-wrap gap-1">
          <v-chip
            v-for="tag in storeTagEntries()"
            :key="tag.id"
            :color="tag.meta?.color || undefined"
            size="x-small"
            variant="tonal"
          >{{ tag.meta?.name }}</v-chip>
        </div>
      </div>

      <div class="flex items-center gap-3 border-t border-line bg-on-surface/[0.02] px-4 py-2 text-xs text-medium-emphasis">
        <template v-if="!hideCounts">
        <span :class="myVote === 1 ? 'text-green-600 dark:text-green-400' : myVote === -1 ? 'text-orange-500' : ''" class="inline-flex items-center gap-1 font-bold">
          <v-icon :class="myVote === 1 ? 'text-green-600! dark:text-green-400!' : myVote === -1 ? 'text-orange-500!' : ''" size="14">{{ myVote === -1 ? 'mdi:arrow-down-bold' : myVote === 1 ? 'mdi:arrow-up-bold' : 'mdi:arrow-up-bold-outline' }}</v-icon>
          {{ voteCount ?? 0 }}
        </span>
        <span class="inline-flex items-center gap-1">
          <v-icon size="14">mdi:comment-outline</v-icon>
          {{ commentCount ?? 0 }}
        </span>
        </template>

        <span class="ml-auto flex items-center gap-1">
          <v-btn variant="text"
            v-if="store.url"
            :aria-label="t('stores.visit.store')"
            :href="store.url || undefined"
            color="medium-emphasis"
            icon="mdi:open-in-new"
            size="x-small"
            target="_blank"
            @click.stop
          />
          <span aria-hidden="true" class="inline-flex items-center gap-1 font-semibold text-primary">
            {{ t('stores.view.store') }}
            <v-icon size="14">mdi:arrow-right</v-icon>
          </span>
        </span>
      </div>
    </v-card>
  </div>
</template>
