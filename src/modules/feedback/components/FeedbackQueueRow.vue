<script lang="ts" setup>
import {formatDate} from '@/utils/dateFormat'

/**
 * The shell of ONE row in a moderators' queue: what kind it is, which entity, when. Each kind brings its own body
 * (default slot) and its own decide buttons (`footer` slot).
 */
defineProps<{
  /** The words and the icon of the kind of row (a page names its own kinds). */
  kindLabel: string
  kindIcon: string
  /** The name of the entity the row is about, and where it lives. */
  title: string
  to: string
  createdAt?: string | null
}>()
</script>

<template>
  <v-card class="p-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0 flex-1">
        <p class="m-0 flex items-center gap-1 text-xs font-bold tracking-wider text-medium-emphasis uppercase">
          <v-icon :icon="kindIcon" color="primary" size="16"/>
          {{ kindLabel }}
        </p>
        <p class="m-0 mt-1 text-sm font-bold">
          <router-link :to="to" class="text-primary">{{ title }}</router-link>
          <slot name="title-extra"/>
        </p>
        <p class="m-0 mt-1 text-xs text-medium-emphasis">{{ formatDate(createdAt) }}</p>
        <div class="mt-2 text-sm">
          <slot/>
        </div>
      </div>
      <div v-if="$slots.actions" class="shrink-0">
        <slot name="actions"/>
      </div>
    </div>
    <slot name="footer"/>
  </v-card>
</template>
