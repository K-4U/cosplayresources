<script lang="ts" setup>
import {useI18n} from 'vue-i18n';
import {VERIFICATION_CODE_LENGTH} from '@/modules/users/constants/authValidation';

withDefaults(defineProps<{
  email: string;
  resendCooldown: number;
  isResendEnabled: boolean;
  resendLoading: boolean;
  hideHeader?: boolean;
  errorMessage?: string;
}>(), {
  hideHeader: false,
});

const verificationCode = defineModel<string>('verificationCode', {required: true});

const emit = defineEmits<{
  'finish': [];
  'resend': [];
}>();

const {t} = useI18n();
</script>

<template>
  <div>
    <div v-if="!hideHeader" class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:shield-key-outline" size="56"/>
      <div class="text-2xl font-heading font-bold">{{ t('auth.signup.step3Title') }}</div>
      <div class="text-sm text-medium-emphasis mt-1">{{
          t('auth.signup.step3Subtitle', {email: email.trim()})
        }}
      </div>
    </div>

    <v-otp-input
        v-model="verificationCode"
        :error="!!errorMessage"
        :length="VERIFICATION_CODE_LENGTH"
        autofocus
        variant="outlined"
        @finish="emit('finish')"
    />
    <div v-if="errorMessage" class="text-error text-xs text-center mt-2" role="alert">{{ errorMessage }}</div>

    <div class="text-center mt-5">
      <span class="text-sm text-medium-emphasis">{{ t('auth.signup.noEmailReceived') }}</span>
      <v-btn prepend-icon="mdi:refresh"
          :disabled="!isResendEnabled || resendLoading"
          :loading="resendLoading"
          class="ml-1"
          density="compact"
          size="small"
          @click="emit('resend')"
      >
        <template v-if="isResendEnabled">{{ t('auth.signup.resend.code') }}</template>
        <template v-else>{{ t('auth.signup.resend.in', {seconds: resendCooldown}) }}</template>
      </v-btn>
    </div>
  </div>
</template>
