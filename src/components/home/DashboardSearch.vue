<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {useDisplay} from 'vuetify'
import KeyBadges from '@/components/actions/KeyBadges.vue'
import {parseBinding} from '@/composables/actionKeys'
import {useActionsDialog} from '@/composables/useActionsDialog'

/** Same trigger as the app bar's Ctrl/Cmd+K button, wide: opens the actions dialog (phones have no keyboard, so they go to /search). */
const {t} = useI18n()
const dialog = useActionsDialog()
const router = useRouter()
const {mobile} = useDisplay()
const KEY = [parseBinding('mod+k')]

function open() {
  if (mobile.value) void router.push('/search')
  else dialog.openActions('button')
}
</script>

<template>
  <button
      :aria-label="t('search.fieldLabel')"
      aria-keyshortcuts="Control+K Meta+K"
      class="mt-6 flex h-12 w-full max-w-xl cursor-pointer items-center gap-3 rounded-lg border border-line-strong bg-background px-4 text-start text-medium-emphasis transition-colors duration-150 hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
      data-testid="dashboard-search"
      type="button"
      @click="open"
  >
    <v-icon aria-hidden="true" size="20">mdi:magnify</v-icon>
    <span class="grow">{{ t('search.placeholder') }}</span>
    <KeyBadges :bindings="KEY" class="max-md:hidden"/>
  </button>
</template>
