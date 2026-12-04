<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SearchHitRow from '@/components/search/SearchHitRow.vue'
import {groupCountLabel, isSearchType, OVERVIEW_HITS, SEARCH_TYPE_ICONS, type SearchGroup} from '@/utils/search'

/** The results of one type: a heading with its count, the first few rows (all of them when `expanded`), and "Show all". */
const props = defineProps<{
  group: SearchGroup
  /** The searched words, marked in each row's excerpt. */
  query?: string
  /** The whole list of this type (a type is picked), instead of the first few. */
  expanded?: boolean
}>()

const emit = defineEmits<{
  'show-all': []
}>()

const {t} = useI18n()

const headingId = computed(() => `search-group-${props.group.type}`)
const countLabel = computed(() => groupCountLabel(props.group))
const visible = computed(() => (props.expanded ? props.group.hits : props.group.hits.slice(0, OVERVIEW_HITS)))
const hasMore = computed(() => !props.expanded && props.group.hits.length > OVERVIEW_HITS)
const icon = computed(() => (isSearchType(props.group.type) ? SEARCH_TYPE_ICONS[props.group.type] : 'mdi:magnify'))
</script>

<template>
  <section :aria-labelledby="headingId" class="flex flex-col gap-3">
    <div class="flex items-center gap-2">
      <v-icon aria-hidden="true" class="text-primary" size="22">{{ icon }}</v-icon>
      <h2 :id="headingId" class="m-0 font-heading text-xl font-bold">{{ t(`search.types.${group.type}`) }}</h2>
      <span class="rounded-full border border-line px-2 text-xs font-bold text-medium-emphasis">{{ countLabel }}</span>
    </div>

    <ul class="m-0 flex list-none flex-col gap-3 p-0">
      <li v-for="hit in visible" :key="`${hit.type}:${hit.id}`">
        <SearchHitRow :hit="hit" :query="query"/>
      </li>
    </ul>

    <div v-if="hasMore" class="flex">
      <v-btn append-icon="mdi:arrow-right" variant="text" @click="emit('show-all')">
        {{ t('search.showAll', {count: countLabel}) }}
      </v-btn>
    </div>
    <p v-if="expanded && group.capped" class="m-0 text-sm text-medium-emphasis">
      {{ t('search.capped', {count: group.hits.length}) }}
    </p>
  </section>
</template>
