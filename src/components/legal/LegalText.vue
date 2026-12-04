<script lang="ts" setup>
import {computed} from 'vue'
import {parseLegalText} from '@/utils/legalText'

/** A legal message with its links: `[label](/path)` and the contact email become real, underlined links. */
const props = defineProps<{ text: string }>()

const LINK_CLASS = 'text-primary underline underline-offset-2 hover:decoration-2'

const segments = computed(() => parseLegalText(props.text).map((segment) => ({
  ...segment,
  internal: segment.kind === 'link' && segment.href.startsWith('/'),
  external: segment.kind === 'link' && /^https?:/.test(segment.href),
})))
</script>

<template>
  <template v-for="(segment, index) in segments" :key="index">
    <router-link v-if="segment.kind === 'link' && segment.internal" :class="LINK_CLASS" :to="segment.href">
      {{ segment.text }}
    </router-link>
    <a
        v-else-if="segment.kind === 'link'"
        :class="LINK_CLASS"
        :href="segment.href"
        :rel="segment.external ? 'noopener noreferrer' : undefined"
        :target="segment.external ? '_blank' : undefined"
    >{{ segment.text }}</a>
    <template v-else>{{ segment.text }}</template>
  </template>
</template>
