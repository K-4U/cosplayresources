<script setup lang="ts">
import type {ViewMode} from '@/types/viewMode'

const props = withDefaults(defineProps<{
  items: unknown[]
  viewMode: ViewMode
  getItemKey?: (item: unknown, index: number) => string | number
  isFavourite?: (item: unknown) => boolean
  isDraft?: (item: unknown) => boolean
}>(), {
  getItemKey: undefined,
  isFavourite: undefined,
  isDraft: undefined,
})

function itemKey(item: unknown, index: number) {
  return props.getItemKey?.(item, index) ?? index
}

function isFavouriteItem(item: unknown) {
  return props.isFavourite?.(item) ?? false
}

function isDraftItem(item: unknown) {
  return props.isDraft?.(item) ?? false
}
</script>

<template>
  <v-row v-if="viewMode === 'grid'">
    <v-col
      v-for="(item, index) in items"
      :key="itemKey(item, index)"
      class="pt-4 pb-3"
      cols="12"
      lg="4"
      md="4"
      sm="6"
      xl="3"
    >
      <div class="h-full flex flex-col">
        <slot
          :is-draft="isDraftItem(item)"
          :is-favourite="isFavouriteItem(item)"
          :item="item"
          name="grid-item"
        />
      </div>
    </v-col>
  </v-row>
  <div v-else class="flex flex-col gap-3">
    <div v-for="(item, index) in items" :key="itemKey(item, index)" class="pb-1">
      <slot
        :is-draft="isDraftItem(item)"
        :is-favourite="isFavouriteItem(item)"
        :item="item"
        name="list-item"
      />
    </div>
  </div>
</template>
