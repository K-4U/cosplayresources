<script lang="ts" setup>
import {useId} from 'vue'

defineProps<{
  title: string
  hint?: string
}>()

const headingId = useId()
</script>

<template>
  <section :aria-labelledby="headingId">
    <h3 :id="headingId" class="m-0 text-base font-semibold">{{ title }}</h3>
    <p v-if="hint" class="m-0 mt-1 text-sm text-medium-emphasis">{{ hint }}</p>
    <div class="mt-3">
      <slot/>
    </div>
  </section>
</template>
