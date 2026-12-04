<script lang="ts" setup>
/**
 * A `v-select` that keeps its anchored dropdown on desktop, but on a phone opens the options in a bottom sheet
 * (an anchored menu is cramped there: it covers the next field and runs under sticky bars). The closed field,
 * label, clear button and validation are still the `v-select`; every other attribute is passed through to it.
 * Single choice only: a select that needs search or multiple values is a different control.
 */
import {computed, ref, useAttrs, watch} from 'vue'
import {useDisplay} from 'vuetify'
import BottomSheetPanel from './BottomSheetPanel.vue'

defineOptions({inheritAttrs: false})

const props = withDefaults(defineProps<{
  // Same loose typing as `v-select` itself: the value is whatever the items hold (string, number, null).
  modelValue?: any
  /** Plain values, or objects read through `itemTitle` / `itemValue`, like `v-select`. */
  items: readonly unknown[]
  label?: string
  itemTitle?: string
  itemValue?: string
}>(), {
  modelValue: undefined,
  label: undefined,
  itemTitle: 'title',
  itemValue: 'value',
})

const emit = defineEmits<{
  'update:modelValue': [value: any]
}>()

const attrs = useAttrs()
const {mobile} = useDisplay()

const menuOpen = ref(false)
const sheetOpen = ref(false)
const select = ref<{ focus: () => void } | null>(null)
const panel = ref<InstanceType<typeof BottomSheetPanel> | null>(null)

const sheetTitle = computed(() => props.label ?? (attrs['aria-label'] as string | undefined))

const options = computed(() => props.items.map((item) => {
  if (item !== null && typeof item === 'object') {
    const record = item as Record<string, unknown>
    return {title: String(record[props.itemTitle] ?? ''), value: record[props.itemValue]}
  }
  return {title: String(item), value: item}
}))

// On a phone the select's own menu never shows: the moment it asks to open, the sheet opens instead.
watch(menuOpen, (open) => {
  if (!open || !mobile.value) return
  menuOpen.value = false
  sheetOpen.value = true
}, {flush: 'sync'})

function choose(value: unknown) {
  emit('update:modelValue', value)
  closeSheet()
}

function closeSheet() {
  sheetOpen.value = false
  // The sheet has no activator element, so hand focus back to the field ourselves.
  select.value?.focus()
}
</script>

<template>
  <v-select
      ref="select"
      v-model:menu="menuOpen"
      v-bind="$attrs"
      :item-title="itemTitle"
      :item-value="itemValue"
      :items="items as any[]"
      :label="label"
      :model-value="modelValue"
      @update:model-value="emit('update:modelValue', $event)"
  />

  <v-bottom-sheet v-model="sheetOpen" :aria-label="sheetTitle" @after-enter="panel?.focusFirst()" @after-leave="select?.focus()">
    <BottomSheetPanel ref="panel" :title="sheetTitle" @close="closeSheet">
      <v-list :aria-label="sheetTitle" class="py-0" role="listbox">
        <v-list-item
            v-for="(option, index) in options"
            :key="index"
            :active="option.value === modelValue"
            :aria-selected="option.value === modelValue"
            :title="option.title"
            min-height="56"
            role="option"
            @click="choose(option.value)"
        >
          <template v-if="option.value === modelValue" #append>
            <v-icon icon="mdi:check"/>
          </template>
        </v-list-item>
      </v-list>
    </BottomSheetPanel>
  </v-bottom-sheet>
</template>
