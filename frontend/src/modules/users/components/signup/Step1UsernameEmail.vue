<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue';
import {useI18n} from 'vue-i18n';
import TurnstileWidget from '../TurnstileWidget.vue';
import {backendConfig} from '@/config/backend';

type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';
type EmailStatus = 'idle' | 'checking' | 'available' | 'taken';

const props = defineProps<{
  username: string;
  status: UsernameStatus;
  suggestions?: string[];
  email: string;
  emailStatus: EmailStatus;
}>();

const emit = defineEmits<{
  'update:username': [value: string];
  'update:email': [value: string];
  'update:turnstileToken': [value: string];
}>();

const {t} = useI18n();
const usernameFieldRef = ref();
onMounted(() => usernameFieldRef.value?.focus());

const siteKey = backendConfig.turnstileSiteKey;
const isEmailFormatValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(props.email.trim()));

const usernameAppendIcon = computed(() => {
  if (props.status === 'available') return 'mdi:check-circle';
  if (props.status === 'taken' || props.status === 'invalid') return 'mdi:close-circle';
  return undefined;
});

const usernameColor = computed(() => {
  if (props.status === 'available') return 'success';
  if (props.status === 'taken' || props.status === 'invalid') return 'error';
  return 'primary';
});

const usernameHint = computed(() => {
  if (props.status === 'checking') return t('auth.signupWizard.usernameChecking');
  if (props.status === 'available') return t('auth.signupWizard.usernameAvailable');
  if (props.status === 'taken') return t('auth.signupWizard.usernameTaken');
  if (props.status === 'invalid') return t('auth.signupWizard.usernameInvalid');
  return t('auth.signupWizard.usernameHint');
});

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
  if (props.emailStatus === 'checking') return t('auth.signupWizard.emailChecking');
  if (props.emailStatus === 'available') return t('auth.signupWizard.emailAvailable');
  if (props.emailStatus === 'taken') return t('auth.signupWizard.emailTaken');
  if (props.email && !isEmailFormatValid.value) return t('auth.signup.invalidEmail');
  return '';
});

const showSuggestions = computed(() => props.status === 'taken' && props.suggestions && props.suggestions.length > 0);
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:at" size="56"/>
      <div class="text-headline-small font-weight-bold">{{ t('auth.signup.step1Title') }}</div>
      <div class="text-body-medium text-medium-emphasis mt-1">{{ t('auth.signup.step1Subtitle') }}</div>
    </div>

    <div class="d-flex flex-column ga-4">
      <v-text-field
          ref="usernameFieldRef"
          :append-inner-icon="status === 'checking' ? undefined : usernameAppendIcon"
          :color="usernameColor"
          :error="status === 'taken' || status === 'invalid'"
          :hint="usernameHint"
          :label="t('auth.signupWizard.usernameLabel')"
          :model-value="username"
          persistent-hint
          prepend-inner-icon="mdi:at"
          rounded="xl"
          variant="outlined"
          @update:model-value="emit('update:username', String($event ?? '').toLowerCase())"
      >
        <template v-if="status === 'checking'" #append-inner>
          <v-progress-circular color="primary" indeterminate size="18" width="2"/>
        </template>
      </v-text-field>

      <Transition name="fade">
        <div v-if="showSuggestions" class="mb-2">
          <div class="text-body-small text-medium-emphasis mb-2">{{ t('auth.signupWizard.trySuggestion') }}</div>
          <v-chip-group>
            <v-chip
                v-for="s in suggestions"
                :key="s"
                color="primary"
                variant="tonal"
                @click="emit('update:username', s)"
            >
              @{{ s }}
            </v-chip>
          </v-chip-group>
        </div>
      </Transition>

      <v-text-field
          :append-inner-icon="emailStatus === 'checking' ? undefined : emailAppendIcon"
          :color="emailColor"
          :error="emailStatus === 'taken' || (!!email && !isEmailFormatValid)"
          :hint="emailHint"
          :label="t('auth.signup.emailLabel')"
          :model-value="email"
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
    </div>

    <TurnstileWidget
        v-if="siteKey"
        :site-key="siteKey"
        class="mt-6"
        @expired="emit('update:turnstileToken', '')"
        @token="emit('update:turnstileToken', $event)"
    />
  </div>
</template>

<style scoped>
.fade-enter-active, .fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from, .fade-leave-to {
  opacity: 0;
}
</style>
