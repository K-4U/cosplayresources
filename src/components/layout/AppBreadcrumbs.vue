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
      <router-link
          v-if="item.to && !item.disabled"
          :to="item.to"
          class="text-primary text-decoration-none font-weight-medium text-body-2"
      >{{ item.title }}
      </router-link>
      <span v-else class="text-medium-emphasis text-body-2">{{ item.title }}</span>
    </template>
  </v-breadcrumbs>
</template>
