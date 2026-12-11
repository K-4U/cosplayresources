<script setup lang="ts">
import {storePath} from '@/utils/slugRoute'
import type {Schema} from '@amplify/data/resource'
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import {getAssetUrl} from '@/utils/assetUrl'
import {wasEdited} from '@/utils/dateFormat'
import FactPills from '@/components/ui/FactPills.vue'
import StoreClosedPill from '@/modules/stores/components/StoreClosedPill.vue'
import StoreNearMeFact from '@/modules/stores/components/StoreNearMeFact.vue'
import type {LocationRecord} from '@/modules/stores/composables/useStoreLocations'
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
}>()

const dateInfo = computed(() => wasEdited(props.store.createdAt, props.store.updatedAt)
    ? {prefix: t('common.updated'), date: props.store.updatedAt}
    : {prefix: t('common.added.label'), date: props.store.createdAt})

function storeTagEntries() {
  return (props.store.tagIds ?? [])
    .filter((tagId): tagId is string => Boolean(tagId))
    .map(tagId => ({id: tagId, meta: props.tagLookup?.get(tagId)}))
    .filter(entry => Boolean(entry.meta))
}
</script>

<template>
  <v-card
    :class="['overflow-hidden transition-transform duration-150 hover:translate-x-1', draft ? 'bg-[color-mix(in_srgb,rgb(var(--v-theme-warning))_6%,rgb(var(--v-theme-card)))]! border-dashed! border-warning/55!' : '', isFavourite ? 'border-error/35!' : '']"
    :to="store.draftOnly ? `${storePath(store)}/edit` : storePath(store)"
    variant="flat"
  >
    <div class="flex items-stretch">
      <div class="flex min-h-[120px] w-16 shrink-0 flex-col items-center justify-center gap-2 rounded-l-[12px] border-r border-[rgb(var(--v-border-color)/0.15)] bg-on-surface/2 py-3">
        <div class="flex flex-col items-center">
          <v-icon
              :class="myVote === 1 ? 'text-green-600! dark:text-green-400!' : myVote === -1 ? 'text-orange-500!' : ''"
              :color="myVote ? undefined : 'medium-emphasis'"
              size="18"
          >{{ myVote === -1 ? 'mdi:arrow-down-bold' : myVote === 1 ? 'mdi:arrow-up-bold' : 'mdi:arrow-up-bold-outline' }}</v-icon>
          <span
              :class="myVote === 1 ? 'text-green-600 dark:text-green-400' : myVote === -1 ? 'text-orange-500' : 'text-medium-emphasis'"
              class="text-sm font-black"
          >{{ voteCount ?? 0 }}</span>
        </div>
        <div class="flex flex-col items-center text-medium-emphasis">
          <v-icon size="15">mdi:comment-outline</v-icon>
          <span class="text-xs">{{ commentCount ?? 0 }}</span>
        </div>
      </div>

      <div class="min-h-[120px] w-[180px] shrink-0 overflow-hidden bg-primary/8">
        <v-img
          v-if="store.screenshotKey"
          :src="getAssetUrl(store.screenshotKey)"
          class="h-full w-full"
          cover
        >
          <template #error>
            <div class="flex items-center justify-center h-full">
              <v-icon color="primary" size="24">{{ store.url ? 'mdi:web' : 'mdi:storefront-outline' }}</v-icon>
            </div>
          </template>
        </v-img>
        <div v-else class="flex items-center justify-center h-full">
          <v-icon color="primary" size="24">{{ store.url ? 'mdi:web' : 'mdi:storefront-outline' }}</v-icon>
        </div>
      </div>

      <div class="grow min-w-0 p-5 flex flex-col justify-between">
        <div>
          <div class="flex items-center gap-2">
            <span class="font-bold text-base grow">{{ store.name || t('drafts.untitled') }}</span>
            <v-chip v-if="draft" color="warning" size="x-small" variant="tonal">{{ t('drafts.draft') }}</v-chip>
            <StoreClosedPill v-if="isClosedStore(store)"/>
            <v-icon v-if="isFavourite" color="error" size="14">mdi:heart</v-icon>
            <v-spacer/>
            <span class="text-xs text-medium-emphasis whitespace-nowrap">
              <RelativeDate :date="dateInfo.date" :prefix="dateInfo.prefix"/>
            </span>
          </div>
          <div v-if="store.url" class="flex items-center gap-1 mb-2">
            <img
              v-if="store.faviconUrl"
              :alt="store.name ?? ''"
              :src="store.faviconUrl"
              class="size-[13px] shrink-0 rounded-[2px] object-contain"
              @error="($event.target as HTMLImageElement).style.display = 'none'"
            />
            <v-icon v-else color="medium-emphasis" size="13">mdi:web</v-icon>
            <span class="text-primary text-xs">{{ store.url }}</span>
          </div>
          <FactPills class="mb-2" plain>
            <StorePriceRangeFact :store="store"/>
            <StoreShippingTimeFact :store="store"/>
            <StoreShipFromFact :store="store"/>
            <StoreNearMeFact :locations="isClosedStore(store) ? undefined : locations"/>
          </FactPills>
          <p v-if="store.description" class="text-medium-emphasis text-sm line-clamp-2">
            {{ store.description }}
          </p>
        </div>

        <div class="flex flex-wrap items-end gap-2 mt-2">
          <div v-if="storeTagEntries().length" class="flex flex-wrap gap-1 grow">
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
            class="shrink-0"
            color="primary"
            size="small"
            target="_blank"
            @click.stop
          >
            {{ t('stores.visit.store') }}
          </v-btn>
        </div>
      </div>
    </div>
  </v-card>
</template>
