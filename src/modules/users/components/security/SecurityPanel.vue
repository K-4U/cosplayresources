<script setup lang="ts">
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SectionCard from '@/components/layout/SectionCard.vue'
import ChangeOrSetPasswordForm from '@/modules/users/components/preferences/ChangeOrSetPasswordForm.vue'
import LinkedAccountsSection from '@/modules/users/components/preferences/LinkedAccountsSection.vue'
import TwoStepVerificationSection from '@/modules/users/components/security/TwoStepVerificationSection.vue'
import {useChangePassword} from '@/modules/users/composables/useChangePassword'
import {useTotp} from '@/modules/users/composables/useTotp'
import {usePageActions} from '@/composables/usePageActions'

const {t} = useI18n()
const {
  mode,
  authLoading,
  currentPassword,
  password,
  confirmPassword,
  errors,
  loading,
  error,
  submit,
} = useChangePassword()

// Ctrl/Cmd+S must not set the password while the two-step setup is open on top of the page.
const {setup: totpSetup} = useTotp()

const passwordTitle = computed(() => t(
    mode.value === 'change'
        ? 'preferences.password.title.change'
        : 'preferences.password.title.set',
))

// Ctrl/Cmd+S sets the password, like the button.
usePageActions(() => [
  {
    id: 'password.save',
    labelKey: () => (mode.value === 'change' ? 'preferences.password.title.change' : 'preferences.password.title.set'),
    icon: 'mdi:content-save',
    key: 'mod+s',
    claimKeyWhenDisabled: true,
    permitted: () => !authLoading.value,
    enabled: () => !loading.value && !totpSetup.value,
    disabledReasonKey: 'actions.reasons.busy',
    run: submit,
  },
])
</script>

<template>
  <div class="wired-stack flex flex-col gap-8">
    <SectionCard :title="t('preferences.security.totp.title')" icon="mdi:shield-key-outline" tape-seed="preferences-security">
      <TwoStepVerificationSection/>
    </SectionCard>

    <SectionCard :title="passwordTitle" icon="mdi:lock-outline">
      <div
          v-if="authLoading"
          aria-live="polite"
          class="flex items-center gap-3 text-sm text-medium-emphasis"
      >
        <v-progress-circular color="primary" indeterminate size="20"/>
        <span>{{ t('preferences.password.loading') }}</span>
      </div>

      <ChangeOrSetPasswordForm
          v-else
          v-model:confirm-password="confirmPassword"
          v-model:current-password="currentPassword"
          v-model:password="password"
          :error="error"
          :errors="errors"
          :loading="loading"
          :mode="mode"
          @submit="submit"
      />
    </SectionCard>

    <SectionCard :title="t('preferences.linkedAccounts.title')" icon="mdi:link-variant">
      <LinkedAccountsSection/>
    </SectionCard>
  </div>
</template>
