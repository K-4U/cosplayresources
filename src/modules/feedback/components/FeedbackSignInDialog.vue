<script lang="ts" setup>
import {useRoute} from 'vue-router'
import {useReturnFocus} from '@/composables/useReturnFocus'
import {FEEDBACK_OPENER_FALLBACK} from '../composables/useFeedbackSubmit'
import {useFeedbackText} from '../composables/useFeedbackText'
import {getFeedbackTarget} from '../registry'

/** A guest who tries to report something or suggest a change: why they need an account, and the way to one. */
const props = defineProps<{
  /** The module the guest tried it on: its own words explain what they cannot do yet. */
  module: string
}>()
const open = defineModel<boolean>({required: true})

const {ft} = useFeedbackText(() => getFeedbackTarget(props.module))
const route = useRoute()
useReturnFocus(open, FEEDBACK_OPENER_FALLBACK)
</script>

<template>
  <v-dialog v-model="open" :aria-label="ft('signIn.title')" max-width="420">
    <v-card class="p-6">
      <h2 class="m-0 mb-1 text-lg font-bold">{{ ft('signIn.title') }}</h2>
      <p class="m-0 text-sm text-medium-emphasis">{{ ft('signIn.text') }}</p>
      <div class="mt-5 flex justify-end gap-2">
        <v-btn @click="open = false">{{ $t('common.cancel') }}</v-btn>
        <v-btn :to="{path: '/login', query: {redirect: route.fullPath}}" color="primary" prepend-icon="mdi:login">{{ $t('common.sign.in') }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
