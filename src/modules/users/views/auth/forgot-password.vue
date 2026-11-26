<script setup lang="ts">
definePage({
  meta: {
    redirectIfAuthenticated: true,
    hideAppChrome: true,
  },
})

import {nextTick, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute, useRouter} from 'vue-router'
import ConfirmResetForm from '@/modules/users/components/auth/ConfirmResetForm.vue'
import RequestResetForm from '@/modules/users/components/auth/RequestResetForm.vue'
import {useForgotPasswordFlow} from '@/modules/users/composables/useForgotPasswordFlow'

const {t} = useI18n()
const router = useRouter()
const route = useRoute()
const {
  mode,
  email,
  requestLoading,
  requestState,
  requestError,
  requestSuccessMessage,
  confirmEmail,
  verificationCode,
  newPassword,
  confirmNewPassword,
  canSubmitReset,
  confirmLoading,
  confirmError,
  resendCooldown,
  isResendEnabled,
  resendLoading,
  goToRequest,
  goToConfirm,
  backToChoice,
  requestReset,
  resendCode,
  confirmReset,
} = useForgotPasswordFlow()

const requestResetForm = ref<{ focusEmailField: () => void } | null>(null)
const choiceHeadingRef = ref<HTMLElement | null>(null)

async function handleConfirmReset() {
  const resetConfirmed = await confirmReset()
  if (resetConfirmed) await router.push('/login?reset=1')
}

function focusRequestEmailField() {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      requestResetForm.value?.focusEmailField()
    })
  })
}

async function handleGoToRequest() {
  goToRequest()
  await nextTick()
  focusRequestEmailField()
}

async function handleGoToConfirm() {
  goToConfirm()
}

async function handleBackToChoice() {
  backToChoice()
  await nextTick()
  choiceHeadingRef.value?.focus()
}

onMounted(async () => {
  await nextTick()
  const codeFromQuery = Array.isArray(route.query.code) ? route.query.code[0] : route.query.code
  const emailFromQuery = Array.isArray(route.query.email) ? route.query.email[0] : route.query.email
  const sanitizedCode = typeof codeFromQuery === 'string'
    ? codeFromQuery.replace(/\D/g, '').slice(0, 6)
    : ''
  const normalizedEmail = typeof emailFromQuery === 'string'
    ? emailFromQuery.trim()
    : ''

  if (normalizedEmail) {
    confirmEmail.value = normalizedEmail
    email.value = normalizedEmail
  }
  if (sanitizedCode) verificationCode.value = sanitizedCode

  if (route.query.mode === 'confirm' || sanitizedCode.length === 6) {
    goToConfirm()
    // ConfirmResetForm handles its own focus on mount
  } else {
    choiceHeadingRef.value?.focus()
  }
})
</script>

<template>
  <v-container class="h-full flex items-center justify-center py-8">
    <div style="width: 100%; max-width: 480px;">
      <div class="text-center mb-6">
        <h1 class="text-[28px] leading-9 font-heading font-black">{{ t('auth.forgotPassword.title') }}</h1>
        <div class="text-base text-medium-emphasis mt-2">{{ t('auth.forgotPassword.subtitle') }}</div>
      </div>

      <v-card class="">
        <v-card-text class="p-6">
          <div v-if="mode === 'choice'">
            <h2 ref="choiceHeadingRef" class="sr-only" tabindex="-1">{{ t('auth.forgotPassword.title') }}</h2>

            <v-btn
                class="mb-4 normal-case [&_.v-btn__content]:w-full [&_.v-btn__content]:justify-start"
                block
                color="primary"
                height="auto"
                rounded="xl"
                variant="tonal"
                @click="handleGoToRequest"
            >
              <div class="flex items-center gap-4 py-3 w-full">
                <v-icon color="primary" icon="mdi:email-fast-outline" size="28"/>
                <div class="text-left grow">
                  <div class="text-base font-bold">{{ t('auth.forgotPassword.choice.requestTitle') }}</div>
                  <div class="text-xs text-medium-emphasis text-wrap">{{ t('auth.forgotPassword.choice.requestHint') }}</div>
                </div>
                <v-icon color="medium-emphasis" icon="mdi:chevron-right" size="24"/>
              </div>
            </v-btn>

            <v-btn
                class="normal-case [&_.v-btn__content]:w-full [&_.v-btn__content]:justify-start"
                block
                color="primary"
                height="auto"
                rounded="xl"
                variant="outlined"
                @click="handleGoToConfirm"
            >
              <div class="flex items-center gap-4 py-3 w-full">
                <v-icon color="primary" icon="mdi:shield-key-outline" size="28"/>
                <div class="text-left grow">
                  <div class="text-base font-bold">{{ t('auth.forgotPassword.choice.confirmTitle') }}</div>
                  <div class="text-xs text-medium-emphasis text-wrap">{{ t('auth.forgotPassword.choice.confirmHint') }}</div>
                </div>
                <v-icon color="medium-emphasis" icon="mdi:chevron-right" size="24"/>
              </div>
            </v-btn>
          </div>

          <RequestResetForm
              v-else-if="mode === 'request'"
              ref="requestResetForm"
              :email="email"
              :error-message="requestError"
              :loading="requestLoading"
              :state="requestState"
              :success-message="requestSuccessMessage"
              @continue-to-confirm="handleGoToConfirm"
              @submit="requestReset()"
              @update:email="email = $event"
          />

          <ConfirmResetForm
              v-else
              :can-submit-reset="canSubmitReset"
              :confirm-email="confirmEmail"
              :confirm-error="confirmError"
              :confirm-loading="confirmLoading"
              :confirm-new-password="confirmNewPassword"
              :is-resend-enabled="isResendEnabled"
              :new-password="newPassword"
              :resend-cooldown="resendCooldown"
              :resend-loading="resendLoading"
              :verification-code="verificationCode"
              @resend="resendCode()"
              @submit="handleConfirmReset"
              @update:confirmEmail="confirmEmail = $event"
              @update:confirmNewPassword="confirmNewPassword = $event"
              @update:newPassword="newPassword = $event"
              @update:verificationCode="verificationCode = $event"
          />

          <div v-if="mode !== 'choice'" class="text-center mt-6">
            <v-btn
                color="primary"
                rounded="pill"
                variant="text"
                @click="handleBackToChoice"
            >
              {{ t('auth.forgotPassword.backToChoice') }}
            </v-btn>
          </div>
        </v-card-text>
      </v-card>

      <div class="text-center mt-6 text-sm">
        <router-link class="text-primary font-bold no-underline" to="/login">
          {{ t('auth.forgotPassword.backToLogin') }}
        </router-link>
      </div>
    </div>
  </v-container>
</template>
