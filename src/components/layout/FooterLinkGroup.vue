<script lang="ts" setup>
/** A labelled group of footer links: a small-caps heading and a list (the slot holds the `li`s), in a `nav` named by that heading. */
import {useId} from 'vue'

defineProps<{
  heading: string
}>()

const headingId = useId()
</script>

<template>
  <nav :aria-labelledby="headingId">
    <h2 :id="headingId" class="m-0 mb-1 font-sans text-xs font-bold tracking-wider text-medium-emphasis uppercase">{{ heading }}</h2>
    <ul class="m-0 flex list-none flex-col p-0">
      <slot/>
    </ul>
  </nav>
</template>
