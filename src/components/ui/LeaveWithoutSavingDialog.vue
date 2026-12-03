<script lang="ts" setup>
import {useTemplateRef} from 'vue'

/** Two-way stay/leave dialog for work that exists only on this page (a wizard, a lookup step): nothing is saved yet. */
defineProps<{
  title: string
  text: string
  stayLabel: string
  leaveLabel: string
}>()

const open = defineModel<boolean>({required: true})
const emit = defineEmits<{
  stay: []
  leave: []
}>()

// The `autofocus` attribute only works while a page loads, so focus the safe choice once the dialog is open.
const stayButton = useTemplateRef<{ $el: HTMLElement }>('stayButton')
function focusStay() {
  stayButton.value?.$el.focus()
}
</script>

<template>
  <v-dialog
      :model-value="open"
      aria-labelledby="leave-without-saving-title"
      max-width="480"
      persistent
      @after-enter="focusStay"
      @keydown.esc="emit('stay')"
  >
    <v-card>
      <v-card-title class="p-6 pb-2">
        <h2 id="leave-without-saving-title" class="text-[22px] leading-7 font-heading whitespace-normal">{{ title }}</h2>
      </v-card-title>
      <v-card-text class="px-6 text-base">{{ text }}</v-card-text>
      <v-card-actions class="gap-2 p-4">
        <v-spacer/>
        <v-btn prepend-icon="mdi:pencil-outline" ref="stayButton" color="primary" @click="emit('stay')">{{ stayLabel }}</v-btn>
        <v-btn prepend-icon="mdi:logout" color="error" @click="emit('leave')">{{ leaveLabel }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
