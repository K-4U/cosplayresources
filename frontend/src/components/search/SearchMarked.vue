<script lang="ts" setup>
import {computed} from 'vue'
import {highlightParts} from '@/utils/search'

/** A piece of a result (title, host, excerpt) with the searched words marked. Plain text only, never HTML. */
const props = defineProps<{
  text: string
  /** The searched words. */
  query?: string
}>()

const parts = computed(() => highlightParts(props.text, props.query ?? ''))
</script>

<template>
  <!-- One line on purpose: no whitespace between the parts, so a marked word keeps its neighbours. -->
  <template v-for="(part, index) in parts" :key="index"><mark v-if="part.match" class="rounded-sm bg-primary/15 font-semibold text-high-emphasis">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
</template>
