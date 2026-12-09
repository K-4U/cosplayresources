<script lang="ts" setup>
import {computed} from 'vue';
import {useI18n} from 'vue-i18n';
import type {UsernameStatus} from '@/modules/users/composables/useUsernameAvailability';
import TurnstileWidget from '../TurnstileWidget.vue';
import SignupAgreement from './SignupAgreement.vue';
import UsernameField from './UsernameField.vue';

type EmailStatus = 'idle' | 'checking' | 'available' | 'taken';

const props = defineProps<{
  status: UsernameStatus;
  suggestions?: string[];
  emailStatus: EmailStatus;
  usernameErrorMessages?: string;
  emailErrorMessages?: string;
}>();

const username = defineModel<string>('username', {required: true});
const email = defineModel<string>('email', {required: true});
const turnstileToken = defineModel<string>('turnstileToken', {required: true});
const ageConfirmed = defineModel<boolean>('ageConfirmed', {required: true});

const {t} = useI18n();

const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string;

const emailAppendIcon = computed(() => {
  if (props.emailStatus === 'available') return 'mdi:check-circle';
  if (props.emailStatus === 'taken') return 'mdi:close-circle';
  return undefined;
});

const emailColor = computed(() => {
  if (props.emailStatus === 'available') return 'success';
  if (props.emailStatus === 'taken') return 'error';
  return 'primary';
});

const emailHint = computed(() => {
  if (props.emailStatus === 'checking') return t('auth.signupWizard.email.checking');
  if (props.emailStatus === 'available') return t('auth.signupWizard.email.available');
  if (props.emailStatus === 'taken') return t('auth.signupWizard.email.taken');
  return '';
});
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:at" size="56"/>
      <div class="text-2xl font-heading font-bold">{{ t('auth.signup.step1Title') }}</div>
      <div class="text-sm text-medium-emphasis mt-1">{{ t('auth.signup.step1Subtitle') }}</div>
    </div>

    <div class="flex flex-col gap-4">
      <UsernameField
          v-model="username"
          :error-messages="usernameErrorMessages"
          :status="status"
          :suggestions="suggestions"
      />

      <v-text-field
          :append-inner-icon="emailStatus === 'checking' ? undefined : emailAppendIcon"
          :color="emailColor"
          :error="emailStatus === 'taken'"
          :error-messages="emailErrorMessages"
          :hint="emailHint"
          :label="t('auth.signup.email.label')"
          :model-value="email"
          persistent-hint
          prepend-inner-icon="mdi:email-outline"
          rounded="xl"
          type="email"
          variant="outlined"
          @update:model-value="email = String($event ?? '')"
      >
        <template v-if="emailStatus === 'checking'" #append-inner>
          <v-progress-circular color="primary" indeterminate size="18" width="2"/>
        </template>
      </v-text-field>
      <SignupAgreement v-model:confirmed="ageConfirmed"/>
    </div>

    <TurnstileWidget
        v-if="siteKey"
        :site-key="siteKey"
        class="mt-6"
        @expired="turnstileToken = ''"
        @token="turnstileToken = $event"
    />
  </div>
</template>
