<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {listDiff} from '../utils/suggestionDiff'

const props = defineProps<{
  before: readonly string[]
  after: readonly string[]
  /** The words for a stored value (an option label, a tag name). */
  labelOf: (value: string) => string
}>()

const {t} = useI18n()
const diff = computed(() => listDiff(props.before, props.after))
</script>

<template>
  <ul class="m-0 flex list-none flex-wrap gap-1.5 p-0">
    <li v-for="item in diff.kept" :key="`kept-${item}`">
      <v-chip size="small" variant="outlined">{{ labelOf(item) }}</v-chip>
    </li>
    <li v-for="item in diff.added" :key="`added-${item}`">
      <v-chip prepend-icon="mdi:plus" size="small" variant="tonal">
        <span class="sr-only">{{ t('stores.feedback.diff.added') }}: </span><span class="font-semibold underline decoration-2 underline-offset-2">{{ labelOf(item) }}</span>
      </v-chip>
    </li>
    <li v-for="item in diff.removed" :key="`removed-${item}`">
      <v-chip prepend-icon="mdi:minus" size="small" variant="tonal">
        <span class="sr-only">{{ t('stores.feedback.diff.removed') }}: </span><span class="text-medium-emphasis line-through decoration-2">{{ labelOf(item) }}</span>
      </v-chip>
    </li>
  </ul>
</template>
