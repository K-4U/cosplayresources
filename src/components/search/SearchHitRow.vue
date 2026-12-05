<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SearchHitFacts from '@/components/search/SearchHitFacts.vue'
import SearchMarked from '@/components/search/SearchMarked.vue'
import {searchPresentation} from '@/modules'
import {getAssetUrl} from '@/utils/assetUrl'
import {hitImageSrc, type SearchHit} from '@/utils/search'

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

const presentation = computed(() => searchPresentation(props.hit.type))
const to = computed(() => presentation.value?.route(props.hit) ?? null)
const src = computed(() => hitImageSrc(props.hit.imageKey, getAssetUrl))
const byline = computed(() => presentation.value?.byline?.(props.hit, t)
  ?? (props.hit.subtitle ? {text: props.hit.subtitle, highlight: true} : null))
const icon = computed(() => presentation.value?.icon ?? 'mdi:magnify')
const badge = computed(() => {
  const badge = presentation.value?.badge
  return badge?.show(props.hit) ? badge.component : null
})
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
          :class="presentation?.imageShape === 'circle' ? 'rounded-full' : 'rounded-lg'"
          class="flex size-14 shrink-0 items-center justify-center overflow-hidden border border-line bg-on-surface/2"
      >
        <img v-if="src" :src="src" :class="presentation?.imageFit === 'contain' ? 'size-full object-contain p-3' : 'size-full object-cover'" alt="" loading="lazy">
        <v-icon v-else aria-hidden="true" class="text-primary" size="26">{{ icon }}</v-icon>
      </div>

      <div class="min-w-0 grow">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span class="text-base font-bold"><SearchMarked :query="query" :text="hit.title"/></span>
          <v-chip v-if="status" :color="status === 'deleted' ? 'error' : 'warning'" size="x-small" variant="tonal">
            {{ t(`search.status.${status}`) }}
          </v-chip>
          <component :is="badge" v-if="badge"/>
        </div>
        <p v-if="byline" class="m-0 text-xs text-medium-emphasis">
          <SearchMarked v-if="byline.highlight" :query="query" :text="byline.text"/>
          <template v-else>{{ byline.text }}</template>
        </p>
        <SearchHitFacts :hit="hit" class="mt-2"/>
        <p v-if="hit.excerpt" class="m-0 mt-2 line-clamp-2 text-sm text-medium-emphasis"><SearchMarked :query="query" :text="hit.excerpt"/></p>
      </div>
    </div>
  </v-card>
</template>
