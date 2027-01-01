<script lang="ts" setup>
import ColorChip from '@/components/ui/ColorChip.vue'
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {tipTagLabels, type TipTagLookup} from '../utils/tipTags'

/** The tags of a tip as "Category: Tag" chips in the category's colour. */
const props = defineProps<{
  tip: { tagIds?: (string | null)[] | null }
  lookup?: TipTagLookup
  /** Shows this many, then "+2". */
  max?: number
  size?: string
}>()

const {t} = useI18n()
const labels = computed(() => tipTagLabels(props.tip.tagIds, props.lookup))
const shown = computed(() => labels.value.slice(0, props.max))
const hidden = computed(() => labels.value.length - shown.value.length)
</script>

<template>
  <ul v-if="labels.length" :aria-label="t('tips.field.tags')" class="m-0 flex list-none flex-wrap gap-1 p-0">
    <li v-for="tag in shown" :key="tag.key" class="max-w-full">
      <ColorChip :fill="tag.color" :size="size ?? 'x-small'" class="max-w-full">
        <span class="truncate">{{ tag.label }}</span>
      </ColorChip>
    </li>
    <li v-if="hidden">
      <v-chip :size="size ?? 'x-small'" variant="tonal">
        <span aria-hidden="true">+{{ hidden }}</span>
        <span class="sr-only">{{ t('tips.tagPicker.more', hidden) }}</span>
      </v-chip>
    </li>
  </ul>
</template>
