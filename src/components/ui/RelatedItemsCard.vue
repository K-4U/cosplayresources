<script lang="ts" setup>
import {RouterLink} from 'vue-router'

export interface RelatedItem {
  id: string
  to: string
  title: string
  /** Muted second line, e.g. what the item shares with the current one. Empty parts are skipped, the rest is joined with " • ". */
  subtitle?: (string | null | undefined | false)[]
  /** Small logo shown before the title (e.g. a store's favicon). */
  faviconUrl?: string | null
  /** Shown instead of the logo while there is none. */
  fallbackIcon?: string
}

withDefaults(defineProps<{
  /** Left out when something else (e.g. a tab) already names the list. */
  heading?: string
  icon?: string
  iconColor?: string
  items: RelatedItem[]
  /** Shown instead of the list when there are no items. */
  emptyText?: string
  loading?: boolean
  /** The footer link; both are needed to show it. */
  viewAllLabel?: string
  viewAllTo?: string
}>(), {
  heading: undefined,
  icon: undefined,
  iconColor: 'primary',
  emptyText: undefined,
  loading: false,
  viewAllLabel: undefined,
  viewAllTo: undefined,
})

const subtitleOf = (item: RelatedItem) => (item.subtitle ?? []).filter(Boolean).join(' • ')
</script>

<template>
  <v-card class="p-6">
    <h3 v-if="heading" class="m-0 mb-4 flex items-center gap-2 text-lg font-heading font-bold">
      <v-icon v-if="icon" :color="iconColor" size="20">{{ icon }}</v-icon>
      {{ heading }}
    </h3>

    <v-progress-linear v-if="loading" indeterminate/>

    <p v-else-if="!items.length" class="m-0 text-xs text-medium-emphasis">{{ emptyText }}</p>

    <ul v-else class="m-0 flex list-none flex-col gap-3 p-0">
      <li v-for="item in items" :key="item.id">
        <RouterLink
            :to="item.to"
            class="group flex items-center gap-3 rounded-lg border border-line bg-background/40 p-3.5 text-on-surface no-underline hover:border-line-strong hover:bg-background/70"
        >
          <img
              v-if="item.faviconUrl"
              alt=""
              :src="item.faviconUrl"
              class="size-4 shrink-0 rounded-[2px] object-contain"
              @error="($event.target as HTMLImageElement).style.display = 'none'"
          />
          <v-icon v-else-if="item.fallbackIcon" class="shrink-0 text-medium-emphasis" size="16">{{ item.fallbackIcon }}</v-icon>
          <div class="min-w-0 grow">
            <p class="m-0 line-clamp-2 text-xs leading-snug font-semibold group-hover:text-primary">{{ item.title }}</p>
            <p v-if="subtitleOf(item)" class="m-0 mt-1 truncate text-[11px] text-medium-emphasis">{{ subtitleOf(item) }}</p>
          </div>
          <v-icon class="shrink-0 text-medium-emphasis group-hover:text-primary" size="18">mdi:chevron-right</v-icon>
        </RouterLink>
      </li>
    </ul>

    <div v-if="viewAllLabel && viewAllTo" class="mt-4 border-t border-line pt-3">
      <RouterLink class="flex items-center justify-between text-xs font-semibold text-primary no-underline hover:underline" :to="viewAllTo">
        {{ viewAllLabel }}
        <v-icon size="16">mdi:arrow-right</v-icon>
      </RouterLink>
    </div>
  </v-card>
</template>
