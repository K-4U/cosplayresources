<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue';
import {useI18n} from 'vue-i18n';
import TurnstileWidget from '../TurnstileWidget.vue';

type EmailStatus = 'idle' | 'checking' | 'available' | 'taken';

const props = defineProps<{
  email: string;
  turnstileToken: string;
  emailStatus: EmailStatus;
}>();

const emit = defineEmits<{
  'update:email': [value: string];
  'update:turnstileToken': [value: string];
}>();

const {t} = useI18n();
const fieldRef = ref();
onMounted(() => fieldRef.value?.focus());

const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string;
const isEmailFormatValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(props.email.trim()));

const appendIcon = computed(() => {
  if (props.emailStatus === 'available') return 'mdi:check-circle';
  if (props.emailStatus === 'taken') return 'mdi:close-circle';
  return undefined;
});

const fieldColor = computed(() => {
  if (props.emailStatus === 'available') return 'success';
  if (props.emailStatus === 'taken') return 'error';
  return 'primary';
});

const hint = computed(() => {
  if (props.emailStatus === 'checking') return t('auth.signupWizard.emailChecking');
  if (props.emailStatus === 'available') return t('auth.signupWizard.emailAvailable');
  if (props.emailStatus === 'taken') return t('auth.signupWizard.emailTaken');
  if (props.email && !isEmailFormatValid.value) return t('auth.signup.invalidEmail');
  return '';
});
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:email-outline" size="56"/>
      <div class="text-headline-small font-weight-bold">{{ t('auth.signup.step2Title') }}</div>
      <div class="text-body-medium text-medium-emphasis mt-1">{{ t('auth.signup.step2Subtitle') }}</div>
    </div>

    <v-text-field
        ref="fieldRef"
        :append-inner-icon="emailStatus === 'checking' ? undefined : appendIcon"
        :color="fieldColor"
        :error="emailStatus === 'taken' || (!!email && !isEmailFormatValid)"
        :hint="hint"
        :label="t('auth.signup.emailLabel')"
        :model-value="email"
        class="mb-6"
        persistent-hint
        prepend-inner-icon="mdi:email-outline"
        rounded="xl"
        type="email"
        variant="outlined"
        @update:model-value="emit('update:email', String($event ?? ''))"
    >
      <template v-if="emailStatus === 'checking'" #append-inner>
        <v-progress-circular color="primary" indeterminate size="18" width="2"/>
      </template>
    </v-text-field>

    <TurnstileWidget
        v-if="siteKey"
        :site-key="siteKey"
        @expired="emit('update:turnstileToken', '')"
        @token="emit('update:turnstileToken', $event)"
    />
  </div>
</template>
