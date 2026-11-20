<script lang="ts" setup>
import {useTemplateRef} from 'vue'
import {useI18n} from 'vue-i18n'

defineProps<{
  /** The photo is still uploading: leaving loses the upload (processing, in contrast, keeps going). */
  uploading?: boolean
}>()

const open = defineModel<boolean>({required: true})
const emit = defineEmits<{
  stay: []
  leave: []
}>()

const {t} = useI18n()

// The `autofocus` attribute only works while a page loads, so focus the safe choice once the dialog is open.
const stayButton = useTemplateRef<{ $el: HTMLElement }>('stayButton')
function focusStay() {
  stayButton.value?.$el.focus()
}
</script>

<template>
  <v-dialog
      :model-value="open"
      aria-labelledby="featured-leave-title"
      max-width="480"
      persistent
      @after-enter="focusStay"
      @keydown.esc="emit('stay')"
  >
    <v-card class="tactile-card" data-testid="featured-leave-dialog" elevation="0">
      <v-card-title class="pa-6 pb-2">
        <h2 id="featured-leave-title" class="text-title-large">{{ t('featured.admin.unsaved.title') }}</h2>
      </v-card-title>
      <v-card-text class="px-6 text-body-large">
        {{ uploading ? t('featured.admin.unsaved.uploadText') : t('featured.admin.unsaved.text') }}
      </v-card-text>
      <v-card-actions class="pa-4 ga-2">
        <v-spacer/>
        <v-btn ref="stayButton" color="primary" variant="tonal" @click="emit('stay')">
          {{ t('featured.admin.unsaved.stay') }}
        </v-btn>
        <v-btn color="error" variant="text" @click="emit('leave')">
          {{ t('featured.admin.unsaved.leave') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
