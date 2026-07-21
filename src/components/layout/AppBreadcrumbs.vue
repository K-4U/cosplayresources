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
  <v-breadcrumbs :items="items" class="pa-0 mb-6">
    <template #divider>
      <v-icon color="medium-emphasis" size="x-small">mdi:chevron-right</v-icon>
    </template>
    <template #title="{ item }">
      <span
          :class="item.to && !item.disabled
            ? 'text-primary text-decoration-none font-weight-medium text-body-medium'
            : 'text-medium-emphasis text-body-medium'"
      >
        {{ item.title }}
      </span>
    </template>
  </v-breadcrumbs>
</template>
