<script lang="ts" setup>
// @level L3-Humble
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {UsernameStatus} from '@/modules/users/composables/useUsernameAvailability'
import {normalizeUsernameInput} from '@/modules/users/constants/signup'

const props = defineProps<{
  status: UsernameStatus
  suggestions?: string[]
  errorMessages?: string
}>()

const username = defineModel<string>({required: true})

const {t} = useI18n()
const fieldRef = ref<{ focus?: () => void } | null>(null)

onMounted(() => fieldRef.value?.focus?.())

const isUnavailable = computed(() => props.status === 'taken' || props.status === 'invalid')

const appendIcon = computed(() => {
  if (props.status === 'available') return 'mdi:check-circle'
  return isUnavailable.value ? 'mdi:close-circle' : undefined
})

const color = computed(() => {
  if (props.status === 'available') return 'success'
  return isUnavailable.value ? 'error' : 'primary'
})

const hint = computed(() => {
  if (props.status === 'checking') return t('auth.signupWizard.username.checking')
  if (props.status === 'available') return t('auth.signupWizard.username.available')
  if (props.status === 'taken') return t('auth.signupWizard.username.taken')
  if (props.status === 'invalid') return t('auth.signupWizard.username.invalid')
  return t('auth.signupWizard.username.hint')
})

const showSuggestions = computed(() => props.status === 'taken' && Boolean(props.suggestions?.length))
</script>

<template>
  <div>
    <v-text-field
      ref="fieldRef"
      :append-inner-icon="status === 'checking' ? undefined : appendIcon"
      :color="color"
      :error="isUnavailable || Boolean(errorMessages)"
      :error-messages="errorMessages"
      :hint="hint"
      :label="t('auth.signupWizard.username.label')"
      :model-value="username"
      persistent-hint
      prepend-inner-icon="mdi:at"
      rounded="xl"
      variant="outlined"
      @update:model-value="username = normalizeUsernameInput(String($event ?? ''))"
    >
      <template v-if="status === 'checking'" #append-inner>
        <v-progress-circular color="primary" indeterminate size="18" width="2"/>
      </template>
    </v-text-field>

    <Transition enter-active-class="transition-opacity duration-200 ease-[ease]" leave-active-class="transition-opacity duration-200 ease-[ease]" enter-from-class="opacity-0" leave-to-class="opacity-0">
      <div v-if="showSuggestions" class="mb-2">
        <div class="text-xs text-medium-emphasis mb-2">{{ t('auth.signupWizard.trySuggestion') }}</div>
        <v-chip-group>
          <v-chip
            v-for="suggestion in suggestions"
            :key="suggestion"
            color="primary"
            variant="tonal"
            @click="username = suggestion"
          >
            @{{ suggestion }}
          </v-chip>
        </v-chip-group>
      </div>
    </Transition>
  </div>
</template>
