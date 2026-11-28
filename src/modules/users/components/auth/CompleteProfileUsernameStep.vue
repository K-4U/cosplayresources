<script lang="ts" setup>
// @level L3-Humble
import {useI18n} from 'vue-i18n'
import UsernameField from '@/modules/users/components/signup/UsernameField.vue'
import type {UsernameStatus} from '@/modules/users/composables/useUsernameAvailability'

defineProps<{
  status: UsernameStatus
  suggestions?: string[]
  errorMessages?: string
}>()

const username = defineModel<string>('username', {required: true})

const {t} = useI18n()
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:at" size="56"/>
      <div class="text-2xl font-heading font-bold">{{ t('auth.completeProfile.usernameStepTitle') }}</div>
      <div class="text-sm text-medium-emphasis mt-1">{{ t('auth.completeProfile.usernameStepSubtitle') }}</div>
    </div>

    <UsernameField
      v-model="username"
      :error-messages="errorMessages"
      :status="status"
      :suggestions="suggestions"
    />
  </div>
</template>
