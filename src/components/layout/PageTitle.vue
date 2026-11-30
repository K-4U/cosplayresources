<script lang="ts" setup>
import {computed, type PropType} from 'vue'
import {isValidPageTitle, parsePageTitle} from '@/utils/pageTitle'

/**
 * The big serif title at the top of a page. The second word carries the accent colour; in a title with an
 * ampersand ("Tips & Tricks") the accent starts at the ampersand. Only one or two words are accepted
 * (three when the middle one is "&"): anything longer fails the prop check in development and is shown in plain
 * text, with no accent, so a long translation never breaks the page.
 */
const props = defineProps({
  title: {
    type: String,
    required: true,
    validator: (value: string) => isValidPageTitle(value),
  },
  tag: {
    type: String as PropType<'h1' | 'h2'>,
    default: 'h1',
  },
})

const parts = computed(() => parsePageTitle(props.title))
</script>

<template>
  <component :is="tag" class="m-0 text-4xl font-heading font-extrabold tracking-tight">
    <template v-if="parts">{{ parts.lead }}<template v-if="parts.accent">{{ ' ' }}<span class="text-primary">{{ parts.accent }}</span></template></template>
    <template v-else>{{ title }}</template>
  </component>
</template>
