<script setup lang="ts">
import type {ViewMode} from '@/stores/settings'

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
      class="resource-grid-col"
      cols="12"
      lg="3"
      md="4"
      sm="6"
    >
      <div class="resource-grid-item-clip">
        <slot
          :is-draft="isDraftItem(item)"
          :is-favourite="isFavouriteItem(item)"
          :item="item"
          name="grid-item"
        />
      </div>
    </v-col>
  </v-row>
  <div v-else class="d-flex flex-column ga-3">
    <div v-for="(item, index) in items" :key="itemKey(item, index)" class="resource-list-item-clip">
      <slot
        :is-draft="isDraftItem(item)"
        :is-favourite="isFavouriteItem(item)"
        :item="item"
        name="list-item"
      />
    </div>
  </div>
</template>

<style scoped>
.resource-grid-col {
  padding-block: 4px;
  overflow: hidden;
}

.resource-grid-item-clip {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.resource-list-item-clip {
  overflow: hidden;
  padding-right: 4px;
}
</style>
