<script lang="ts" setup>
/**
 * The inside of a bottom sheet: a title bar with a close button above whatever the sheet holds. Used by
 * `BottomSheetSelect` and `BottomSheetMenu` so every phone popup looks and closes the same way. The `v-bottom-sheet`
 * around it already provides the dialog role and Escape. Tab is wrapped here, because the page behind the sheet is
 * not inert and focus would otherwise step out onto it. `focusFirst()` is for the parent to call once the sheet has
 * opened: it puts focus on the selected option, else the first item, else the close button.
 */
import {ref} from 'vue'
import {useI18n} from 'vue-i18n'

defineProps<{
  title?: string
}>()

const emit = defineEmits<{
  close: []
}>()

const {t} = useI18n()
const card = ref<{ $el: HTMLElement } | null>(null)

// Roving-focus rows (tabindex -2) are reached with the arrow keys, so they are not Tab stops.
const TAB_STOPS = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"]):not([tabindex="-2"])'

function tabStops(): HTMLElement[] {
  return Array.from(card.value?.$el.querySelectorAll<HTMLElement>(TAB_STOPS) ?? [])
}

function wrapTab(event: KeyboardEvent) {
  if (event.key !== 'Tab') return
  const stops = tabStops()
  if (stops.length === 0) return
  const first = stops[0]
  const last = stops[stops.length - 1]
  const active = document.activeElement
  const outside = !card.value?.$el.contains(active)
  if (event.shiftKey && (active === first || outside)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (active === last || outside)) {
    event.preventDefault()
    first.focus()
  }
}

function focusFirst() {
  const root = card.value?.$el
  const target = root?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?? root?.querySelector<HTMLElement>('[role="option"], .v-list-item')
      ?? root?.querySelector<HTMLElement>('button')
  target?.focus()
}

defineExpose({focusFirst})
</script>

<template>
  <v-card ref="card" @keydown="wrapTab">
    <div class="flex items-center justify-between gap-2 border-b border-dashed border-line-strong py-2 pl-4 pr-2">
      <h2 class="m-0 text-title-medium">{{ title }}</h2>
      <v-btn :aria-label="t('common.close.label')" icon="mdi:close" variant="text" @click="emit('close')"/>
    </div>

    <div class="max-h-[70dvh] overflow-y-auto">
      <slot/>
    </div>
  </v-card>
</template>
