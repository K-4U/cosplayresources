<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue';
import {useI18n} from 'vue-i18n';

type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

const props = defineProps<{
  username: string;
  status: UsernameStatus;
  suggestions?: string[];
}>();

const emit = defineEmits<{
  'update:username': [value: string];
}>();

const {t} = useI18n();
const fieldRef = ref();
onMounted(() => fieldRef.value?.focus());

const appendIcon = computed(() => {
  if (props.status === 'available') return 'mdi:check-circle';
  if (props.status === 'taken' || props.status === 'invalid') return 'mdi:close-circle';
  return undefined;
});

const color = computed(() => {
  if (props.status === 'available') return 'success';
  if (props.status === 'taken' || props.status === 'invalid') return 'error';
  return 'primary';
});

const hint = computed(() => {
  if (props.status === 'checking') return t('auth.signupWizard.usernameChecking');
  if (props.status === 'available') return t('auth.signupWizard.usernameAvailable');
  if (props.status === 'taken') return t('auth.signupWizard.usernameTaken');
  if (props.status === 'invalid') return t('auth.signupWizard.usernameInvalid');
  return t('auth.signupWizard.usernameHint');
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

    <v-text-field
        ref="fieldRef"
        :append-inner-icon="status === 'checking' ? undefined : appendIcon"
        :color="color"
        :error="status === 'taken' || status === 'invalid'"
        :hint="hint"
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
      <div v-if="showSuggestions" class="mt-4">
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
