<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SearchHitFacts from '@/components/search/SearchHitFacts.vue'
import SearchMarked from '@/components/search/SearchMarked.vue'
import StoreClosedPill from '@/modules/stores/components/StoreClosedPill.vue'
import {getAssetUrl} from '@/utils/assetUrl'
import {hitImageSrc, hitRoute, SEARCH_TYPE_ICONS, type SearchHit} from '@/utils/search'

/**
 * One search result: a thumbnail (or the type's icon), title, subtitle, fact pills, the passage around the words that
 * matched (the words marked), and, for staff, the status of a row that is not live.
 */
const props = defineProps<{
  hit: SearchHit
  /** The searched words, to mark them in the excerpt. */
  query?: string
}>()

const {t} = useI18n()

const to = computed(() => hitRoute(props.hit))
const src = computed(() => hitImageSrc(props.hit.imageKey, getAssetUrl))
const isProfile = computed(() => props.hit.type === 'profile')
// A store's image is its favicon: small and often square with transparent edges, so it is shown whole, not cropped.
const isFavicon = computed(() => props.hit.type === 'store')
// Under the title: a tip's author, else the subtitle (a store's host, a profile's username).
const byline = computed(() => (props.hit.author ? t('search.by', {name: props.hit.author}) : props.hit.subtitle))
const icon = computed(() => SEARCH_TYPE_ICONS[props.hit.type as keyof typeof SEARCH_TYPE_ICONS] ?? 'mdi:magnify')
// Only `unpublished` and `deleted` ever reach someone who is not staff's eyes as a badge: the Lambda sends `live` rows to everyone.
const status = computed(() => (props.hit.status === 'unpublished' || props.hit.status === 'deleted' ? props.hit.status : null))
</script>

<template>
  <v-card
      :class="[
        'overflow-hidden transition-transform duration-150 hover:translate-x-1',
        status === 'unpublished' ? 'border-dashed! border-warning/55!' : '',
        status === 'deleted' ? 'border-dashed! border-error/35!' : '',
      ]"
      :to="to ?? undefined"
      variant="flat"
  >
    <div class="flex items-start gap-4 p-4">
      <div
          :class="isProfile ? 'rounded-full' : 'rounded-lg'"
          class="flex size-14 shrink-0 items-center justify-center overflow-hidden border border-line bg-on-surface/2"
      >
        <img v-if="src" :src="src" :class="isFavicon ? 'size-full object-contain p-3' : 'size-full object-cover'" alt="" loading="lazy">
        <v-icon v-else aria-hidden="true" class="text-primary" size="26">{{ icon }}</v-icon>
      </div>

      <div class="min-w-0 grow">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span class="text-base font-bold"><SearchMarked :query="query" :text="hit.title"/></span>
          <v-chip v-if="status" :color="status === 'deleted' ? 'error' : 'warning'" size="x-small" variant="tonal">
            {{ t(`search.status.${status}`) }}
          </v-chip>
          <StoreClosedPill v-if="hit.closed"/>
        </div>
        <p v-if="byline" class="m-0 text-xs text-medium-emphasis">
          <template v-if="hit.author">{{ byline }}</template>
          <SearchMarked v-else :query="query" :text="byline"/>
        </p>
        <SearchHitFacts :hit="hit" class="mt-2"/>
        <p v-if="hit.excerpt" class="m-0 mt-2 line-clamp-2 text-sm text-medium-emphasis"><SearchMarked :query="query" :text="hit.excerpt"/></p>
      </div>
    </div>
  </v-card>
</template>
