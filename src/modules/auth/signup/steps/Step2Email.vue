<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue';
import {useI18n} from 'vue-i18n';
import TurnstileWidget from '../../../../components/TurnstileWidget.vue';

const props = defineProps<{
  email: string;
  turnstileToken: string;
}>();

const emit = defineEmits<{
  'update:email': [value: string];
  'update:turnstileToken': [value: string];
}>();

const {t} = useI18n();
const fieldRef = ref();
onMounted(() => fieldRef.value?.focus());

const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string;
const isEmailValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(props.email.trim()));
const emailHint = computed(() => {
  if (props.email && !isEmailValid.value) return t('auth.signup.invalidEmail');
  return '';
});
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi-email-outline" size="56"/>
      <div class="text-h5 font-weight-bold">{{ t('auth.signup.step2Title') }}</div>
      <div class="text-body-2 text-medium-emphasis mt-1">{{ t('auth.signup.step2Subtitle') }}</div>
    </div>

    <v-text-field
        ref="fieldRef"
        :error="!!email && !isEmailValid"
        :hint="emailHint"
        :label="t('auth.signup.emailLabel')"
        :model-value="email"
        class="mb-6"
        persistent-hint
        prepend-inner-icon="mdi-email-outline"
        rounded="xl"
        type="email"
        variant="outlined"
        @update:model-value="emit('update:email', String($event ?? ''))"
    />

    <TurnstileWidget
        v-if="siteKey"
        :site-key="siteKey"
        @expired="emit('update:turnstileToken', '')"
        @token="emit('update:turnstileToken', $event)"
    />

    <div v-if="turnstileToken" class="d-flex align-center justify-center ga-1 mt-3 text-caption text-success">
      <v-icon icon="mdi-shield-check" size="14"/>
      {{ t('auth.signup.captchaVerified') }}
    </div>
  </div>
</template>

