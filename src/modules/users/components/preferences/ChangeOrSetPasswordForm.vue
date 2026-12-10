<script setup lang="ts">
import {computed, nextTick, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import Step4Password from '@/modules/users/components/signup/Step4Password.vue'

const props = defineProps<{
  mode: 'change' | 'set'
  loading: boolean
  error: string
  errors: Partial<Record<'currentPassword' | 'password' | 'confirmPassword', string>>
}>()

const currentPassword = defineModel<string>('currentPassword', {required: true})
const password = defineModel<string>('password', {required: true})
const confirmPassword = defineModel<string>('confirmPassword', {required: true})

const emit = defineEmits<{
  'submit': []
}>()

const {t} = useI18n()
const showCurrentPassword = ref(false)
const currentPasswordField = ref<{ focus?: () => void } | null>(null)

const description = computed(() => t(
    props.mode === 'change'
        ? 'preferences.password.description.change'
        : 'preferences.password.description.set',
))

watch(() => props.errors.currentPassword, async message => {
  if (!message) return
  await nextTick()
  currentPasswordField.value?.focus?.()
})
</script>

<template>
  <v-form @submit.prevent="emit('submit')">
    <p class="m-0 mb-6 text-sm text-medium-emphasis">{{ description }}</p>

    <div class="flex flex-col gap-4">
      <v-text-field
          v-if="mode === 'change'"
          ref="currentPasswordField"
          :append-inner-icon="showCurrentPassword ? 'mdi:eye-off-outline' : 'mdi:eye-outline'"
          :error-messages="errors.currentPassword"
          :label="t('preferences.password.currentPasswordLabel')"
          :model-value="currentPassword"
          :type="showCurrentPassword ? 'text' : 'password'"
          autocomplete="current-password"
          prepend-inner-icon="mdi:lock-outline"
          variant="outlined"
          @click:append-inner="showCurrentPassword = !showCurrentPassword"
          @update:model-value="currentPassword = String($event ?? '')"
      />

      <Step4Password
          v-model:confirm-password="confirmPassword"
          v-model:password="password"
          :confirm-password-error-messages="errors.confirmPassword"
          :password-error-messages="errors.password"
          hide-header
      />

      <v-alert
          v-if="error"
          aria-live="assertive"
          type="error"
          variant="tonal"
      >
        {{ error }}
      </v-alert>

      <v-btn prepend-icon="mdi:lock-check-outline"
          :loading="loading"
          class="self-start max-sm:self-stretch"
          color="primary"
          type="submit"
      >
        {{ t(mode === 'change' ? 'preferences.password.submit.change' : 'preferences.password.submit.set') }}
      </v-btn>
    </div>
  </v-form>
</template>
