<script lang="ts" setup>
import type {RouteLocationRaw} from 'vue-router'

interface BreadcrumbItem {
  title: string
  to?: RouteLocationRaw
  disabled?: boolean
}

defineProps<{
  items: BreadcrumbItem[]
  /** No bottom margin, for when the breadcrumbs share a row with something else. */
  flush?: boolean
}>()
</script>

<template>
  <v-breadcrumbs :class="flush ? 'p-0' : 'p-0 mb-6'" :items="items">
    <template #divider>
      <v-icon color="medium-emphasis" size="x-small">mdi:chevron-right</v-icon>
    </template>
    <template #title="{ item }">
      <span
          :class="item.to && !item.disabled
            ? 'text-primary no-underline font-medium text-sm'
            : 'text-medium-emphasis text-sm'"
      >
        {{ item.title }}
      </span>
    </template>
  </v-breadcrumbs>
</template>

<style scoped>
/* The current page is a disabled item to Vuetify (opacity .38), which fails text contrast: keep it at full strength. */
:deep(.v-breadcrumbs-item--disabled) {
  opacity: 1;
}
</style>
