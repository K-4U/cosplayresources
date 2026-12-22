<script lang="ts" setup>
import {useId} from 'vue'

/** A titled block of the home page, with a link to the full list when there is one. */
defineProps<{
  title: string
  allLabel?: string
  allTo?: string
}>()

const titleId = useId()
</script>

<template>
  <section :aria-labelledby="titleId">
    <div class="mb-6 flex flex-wrap items-center justify-between gap-x-4">
      <h2 :id="titleId" class="m-0 font-heading text-2xl font-bold text-on-surface">{{ title }}</h2>
      <router-link
          v-if="allTo"
          :to="allTo"
          class="inline-flex min-h-11 items-center gap-1 font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {{ allLabel }}
        <v-icon aria-hidden="true" size="18">mdi:arrow-right</v-icon>
      </router-link>
    </div>
    <slot/>
  </section>
</template>
