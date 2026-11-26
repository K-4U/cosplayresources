<script lang="ts" setup>
import type {RouteLocationRaw} from 'vue-router'

interface BreadcrumbItem {
  title: string
  to?: RouteLocationRaw
  disabled?: boolean
}

defineProps<{
  items: BreadcrumbItem[]
}>()
</script>

<template>
  <v-breadcrumbs :items="items" class="p-0 mb-6">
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
