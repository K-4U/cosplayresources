<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import KeyBadges from '@/components/actions/KeyBadges.vue'
import {parseBinding} from '@/composables/actionKeys'
import {useActionsDialog} from '@/composables/useActionsDialog'

/** App-bar button (desktop only) that opens the actions dialog, the way to the site search. Shows its key from 1545px up. */
const {t} = useI18n()
const dialog = useActionsDialog()
const KEY = [parseBinding('mod+k')]
</script>

<template>
  <button
      :aria-label="t('actions.open.label')"
      aria-keyshortcuts="Control+K Meta+K"
      class="inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-background px-2 text-medium-emphasis transition-colors duration-150 hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
      type="button"
      @click="dialog.openActions('button')"
  >
    <v-icon aria-hidden="true" size="16">mdi:magnify</v-icon>
    <KeyBadges :bindings="KEY" class="max-[1544px]:hidden"/>
  </button>
</template>
