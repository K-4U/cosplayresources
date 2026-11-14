<script lang="ts" setup>
// @level L3-Humble
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {UsernameStatus} from '@/modules/users/composables/useUsernameAvailability'
import {normalizeUsernameInput} from '@/modules/users/constants/signup'

const props = defineProps<{
  username: string
  status: UsernameStatus
  suggestions?: string[]
  errorMessages?: string | string[]
}>()

const emit = defineEmits<{
  'update:username': [value: string]
}>()

const {t} = useI18n()
const usernameFieldRef = ref<{ focus?: () => void } | null>(null)

onMounted(() => {
  usernameFieldRef.value?.focus?.()
})

const usernameAppendIcon = computed(() => {
  if (props.status === 'available') return 'mdi:check-circle'
  if (props.status === 'taken' || props.status === 'invalid') return 'mdi:close-circle'
  return undefined
})

const usernameColor = computed(() => {
  if (props.status === 'available') return 'success'
  if (props.status === 'taken' || props.status === 'invalid') return 'error'
  return 'primary'
})

const usernameHint = computed(() => {
  if (props.errorMessages && (!Array.isArray(props.errorMessages) || props.errorMessages.length > 0)) return undefined
  if (props.status === 'checking') return t('auth.signupWizard.usernameChecking')
  if (props.status === 'available') return t('auth.signupWizard.usernameAvailable')
  if (props.status === 'taken') return t('auth.signupWizard.usernameTaken')
  if (props.status === 'invalid') return t('auth.signupWizard.usernameInvalid')
  return t('auth.signupWizard.usernameHint')
})

const showSuggestions = computed(() => props.status === 'taken' && Boolean(props.suggestions?.length))
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:at" size="56"/>
      <div class="text-headline-small font-weight-bold">{{ t('auth.completeProfile.usernameStepTitle') }}</div>
      <div class="text-body-medium text-medium-emphasis mt-1">{{ t('auth.completeProfile.usernameStepSubtitle') }}</div>
    </div>

    <v-text-field
      ref="usernameFieldRef"
      :append-inner-icon="status === 'checking' ? undefined : usernameAppendIcon"
      :color="usernameColor"
      :error="status === 'taken' || status === 'invalid' || Boolean(errorMessages && (!Array.isArray(errorMessages) || errorMessages.length))"
      :error-messages="errorMessages"
      :hint="usernameHint"
      :label="t('auth.signupWizard.usernameLabel')"
      :model-value="username"
      persistent-hint
      prepend-inner-icon="mdi:at"
      rounded="xl"
      variant="outlined"
      @update:model-value="emit('update:username', normalizeUsernameInput(String($event ?? '')))"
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
            v-for="suggestion in suggestions"
            :key="suggestion"
            color="primary"
            variant="tonal"
            @click="emit('update:username', suggestion)"
          >
            @{{ suggestion }}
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
