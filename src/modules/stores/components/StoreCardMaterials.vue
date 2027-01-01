<script lang="ts" setup>
import ColorChip from '@/components/ui/ColorChip.vue'
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'

/** Material id -> its name and the color of its category. */
export type StoreTagLookup = Map<string, {name: string; color?: string | null}>

/** The materials on a store card: the first five, then "+2". The store page shows all of them (`StoreMaterialChips`). */
const MAX_SHOWN = 5

const props = defineProps<{
  store: { tagIds?: (string | null)[] | null }
  lookup?: StoreTagLookup
}>()

const {t} = useI18n()
const materials = computed(() => (props.store.tagIds ?? []).flatMap(id => {
  const material = id ? props.lookup?.get(id) : undefined
  return id && material ? [{id, ...material}] : []
}))
const shown = computed(() => materials.value.slice(0, MAX_SHOWN))
const hidden = computed(() => materials.value.length - shown.value.length)
</script>

<template>
  <ul v-if="materials.length" :aria-label="t('stores.materialsHeading')" class="m-0 flex list-none flex-wrap gap-1 p-0">
    <li v-for="material in shown" :key="material.id" class="max-w-full">
      <ColorChip :fill="material.color" class="max-w-full" size="x-small">
        <span class="truncate">{{ material.name }}</span>
      </ColorChip>
    </li>
    <li v-if="hidden">
      <v-chip size="x-small" variant="tonal">
        <span aria-hidden="true">+{{ hidden }}</span>
        <span class="sr-only">{{ t('stores.moreMaterials', hidden) }}</span>
      </v-chip>
    </li>
  </ul>
</template>
