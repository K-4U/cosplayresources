<script lang="ts" setup>
const props = defineProps<{
  label: string
  /** The `props` the autocomplete/combobox `chip` slot hands out: its `onClick:close` deselects this chip. */
  slotProps: Record<string, unknown>
  /** Accessible name of the remove button, e.g. "Remove Foam": it has to say which chip it removes. */
  removeLabel: string
}>()

function remove(event: MouseEvent) {
  (props.slotProps['onClick:close'] as ((e: MouseEvent) => void) | undefined)?.(event)
}
</script>

<template>
  <!-- A native button instead of VChip's `closable`, whose close label cannot name the chip. -->
  <v-chip :closable="false" :text="label">
    <template #append>
      <button
          :aria-label="removeLabel"
          class="relative ml-1 inline-flex cursor-pointer items-center after:absolute after:-inset-2.5 after:content-['']"
          type="button"
          @click.stop.prevent="remove"
      >
        <v-icon aria-hidden="true" icon="mdi:close-circle" size="16"/>
      </button>
    </template>
  </v-chip>
</template>
