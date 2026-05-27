<script lang="ts" setup>
import {useI18n} from 'vue-i18n';

defineProps<{
  verificationCode: string;
  email: string;
}>();

const emit = defineEmits<{
  'update:verificationCode': [value: string];
  'finish': [];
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
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi-shield-key-outline" size="56"/>
      <div class="text-h5 font-weight-bold">{{ t('auth.signup.step3Title') }}</div>
      <div class="text-body-2 text-medium-emphasis mt-1">{{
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
  </div>
</template>
