<script lang="ts" setup>
import {useI18n} from 'vue-i18n';

withDefaults(defineProps<{
  verificationCode: string;
  email: string;
  resendCooldown: number;
  isResendEnabled: boolean;
  resendLoading: boolean;
  hideHeader?: boolean;
}>(), {
  hideHeader: false,
});

const emit = defineEmits<{
  'update:verificationCode': [value: string];
  'finish': [];
  'resend': [];
}>();

const {t} = useI18n();

function onOtpUpdate(value: string) {
  emit('update:verificationCode', value);
}

function onOtpFinish() {
  emit('finish');
}
</script>

<template>
  <div>
    <div v-if="!hideHeader" class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:shield-key-outline" size="56"/>
      <div class="text-headline-small font-weight-bold">{{ t('auth.signup.step3Title') }}</div>
      <div class="text-body-medium text-medium-emphasis mt-1">{{
          t('auth.signup.step3Subtitle', {email: email.trim()})
        }}
      </div>
    </div>

    <v-otp-input
        :length="6"
        :model-value="verificationCode"
        autofocus
        variant="outlined"
        @finish="onOtpFinish"
        @update:model-value="onOtpUpdate"
    />

    <div class="text-center mt-5">
      <span class="text-body-medium text-medium-emphasis">{{ t('auth.signup.noEmailReceived') }}</span>
      <v-btn
          :disabled="!isResendEnabled || resendLoading"
          :loading="resendLoading"
          class="ml-1"
          density="compact"
          size="small"
          variant="text"
          @click="emit('resend')"
      >
        <template v-if="isResendEnabled">{{ t('auth.signup.resendCode') }}</template>
        <template v-else>{{ t('auth.signup.resendIn', {seconds: resendCooldown}) }}</template>
      </v-btn>
    </div>
  </div>
</template>
