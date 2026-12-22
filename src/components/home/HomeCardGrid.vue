<script generic="T extends {id: string}" lang="ts" setup>
/** Three cards next to each other (stacked on small screens), with placeholders of the same size while loading. */
defineProps<{
  items: T[]
  loading: boolean
  count: number
}>()
</script>

<template>
  <div :aria-busy="loading" class="grid gap-6 md:grid-cols-3">
    <template v-if="loading">
      <v-skeleton-loader v-for="index in count" :key="index" class="rounded-xl border border-line" type="image, article"/>
    </template>
    <template v-else>
      <slot v-for="item in items" :key="item.id" :item="item"/>
    </template>
  </div>
</template>
