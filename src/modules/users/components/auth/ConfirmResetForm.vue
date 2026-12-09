<script setup lang="ts">
import {nextTick, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import Step3Verify from '@/modules/users/components/signup/Step3Verify.vue'
import Step4Password from '@/modules/users/components/signup/Step4Password.vue'

const props = defineProps<{
  errors: Partial<Record<'confirmEmail' | 'verificationCode' | 'password' | 'confirmPassword', string>>
  confirmLoading: boolean
  confirmError: string
  resendCooldown: number
  isResendEnabled: boolean
  resendLoading: boolean
}>()

const confirmEmail = defineModel<string>('confirmEmail', {required: true})
const verificationCode = defineModel<string>('verificationCode', {required: true})
const password = defineModel<string>('password', {required: true})
const confirmPassword = defineModel<string>('confirmPassword', {required: true})

const emit = defineEmits<{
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
  if (!confirmEmail.value.trim()) emailField.value?.focus?.()
})
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <h2 class="text-2xl font-heading font-bold">{{ t('auth.forgotPassword.columnB.title') }}</h2>
      <div class="text-sm text-medium-emphasis mt-1">{{ t('auth.forgotPassword.columnB.subtitle') }}</div>
    </div>

    <v-form @submit.prevent="emit('submit')">
      <h3 class="text-base font-bold mb-2">{{ t('auth.forgotPassword.columnB.email.stepTitle') }}</h3>
      <v-text-field
          ref="emailField"
          :error-messages="errors.confirmEmail"
          :label="t('auth.forgotPassword.columnB.email.label')"
          :model-value="confirmEmail"
          autocomplete="username"
          class="mb-6"
          prepend-inner-icon="mdi:email-outline"
          rounded="xl"
          type="email"
          variant="outlined"
          @update:model-value="confirmEmail = String($event ?? '')"
      />

      <h3 class="text-base font-bold mb-2">{{ t('auth.forgotPassword.columnB.code.stepTitle') }}</h3>
      <Step3Verify
          v-model:verification-code="verificationCode"
          :email="confirmEmail"
          :error-message="errors.verificationCode"
          :is-resend-enabled="isResendEnabled"
          :resend-cooldown="resendCooldown"
          :resend-loading="resendLoading"
          class="mb-6"
          hide-header
          @resend="emit('resend')"
      />

      <h3 class="text-base font-bold mb-2">{{ t('auth.forgotPassword.columnB.passwordStepTitle') }}</h3>
      <Step4Password
          v-model:confirm-password="confirmPassword"
          v-model:password="password"
          :confirm-password-error-messages="errors.confirmPassword"
          :password-error-messages="errors.password"
          hide-header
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

      <v-btn prepend-icon="mdi:lock-reset"
          :loading="confirmLoading"
          block
          class="mt-6"
          color="primary"
          type="submit"
      >
        {{ t('auth.forgotPassword.columnB.submit') }}
      </v-btn>
    </v-form>
  </div>
</template>
