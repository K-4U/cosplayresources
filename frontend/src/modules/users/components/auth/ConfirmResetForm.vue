<script setup lang="ts">
import {nextTick, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import Step3Verify from '@/modules/users/components/signup/Step3Verify.vue'
import Step4Password from '@/modules/users/components/signup/Step4Password.vue'

const props = defineProps<{
  confirmEmail: string
  verificationCode: string
  newPassword: string
  confirmNewPassword: string
  canSubmitReset: boolean
  confirmLoading: boolean
  confirmError: string
  resendCooldown: number
  isResendEnabled: boolean
  resendLoading: boolean
}>()

const emit = defineEmits<{
  'update:confirmEmail': [value: string]
  'update:verificationCode': [value: string]
  'update:newPassword': [value: string]
  'update:confirmNewPassword': [value: string]
  'submit': []
  'resend': []
}>()

const {t} = useI18n()
const emailField = ref<{ focus?: () => void } | null>(null)
const errorRef = ref<HTMLElement | null>(null)

watch(() => props.confirmError, async (message) => {
  if (!message) return
  await nextTick()
  errorRef.value?.focus()
})

onMounted(() => {
  if (!props.confirmEmail.trim()) emailField.value?.focus?.()
})
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <h2 class="text-headline-small font-weight-bold">{{ t('auth.forgotPassword.columnB.title') }}</h2>
      <div class="text-body-medium text-medium-emphasis mt-1">{{ t('auth.forgotPassword.columnB.subtitle') }}</div>
    </div>

    <v-form @submit.prevent="emit('submit')">
      <h3 class="text-title-medium font-weight-bold mb-2">{{ t('auth.forgotPassword.columnB.emailStepTitle') }}</h3>
      <v-text-field
          ref="emailField"
          :label="t('auth.forgotPassword.columnB.emailLabel')"
          :model-value="confirmEmail"
          autocomplete="username"
          class="mb-6"
          prepend-inner-icon="mdi:email-outline"
          rounded="xl"
          type="email"
          variant="outlined"
          @update:model-value="emit('update:confirmEmail', String($event ?? ''))"
      />

      <h3 class="text-title-medium font-weight-bold mb-2">{{ t('auth.forgotPassword.columnB.codeStepTitle') }}</h3>
      <Step3Verify
          :email="confirmEmail"
          :is-resend-enabled="isResendEnabled"
          :resend-cooldown="resendCooldown"
          :resend-loading="resendLoading"
          :verification-code="verificationCode"
          class="mb-6"
          hide-header
          @resend="emit('resend')"
          @update:verificationCode="emit('update:verificationCode', $event)"
      />

      <h3 class="text-title-medium font-weight-bold mb-2">{{ t('auth.forgotPassword.columnB.passwordStepTitle') }}</h3>
      <Step4Password
          :confirm-password="confirmNewPassword"
          :password="newPassword"
          hide-header
          @update:confirmPassword="emit('update:confirmNewPassword', $event)"
          @update:password="emit('update:newPassword', $event)"
      />

      <div
          v-if="confirmError"
          ref="errorRef"
          aria-live="assertive"
          class="mt-4"
          tabindex="-1"
      >
        <v-alert rounded="xl" type="error" variant="tonal">
          {{ confirmError }}
        </v-alert>
      </div>

      <v-btn
          :disabled="!canSubmitReset"
          :loading="confirmLoading"
          block
          class="mt-6"
          color="primary"
          rounded="pill"
          type="submit"
      >
        {{ t('auth.forgotPassword.columnB.submit') }}
      </v-btn>
    </v-form>
  </div>
</template>
