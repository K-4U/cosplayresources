<script setup lang="ts">
import {computed, nextTick, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import Step4Password from '@/modules/users/components/signup/Step4Password.vue'

const props = defineProps<{
  mode: 'change' | 'set'
  currentPassword: string
  newPassword: string
  confirmNewPassword: string
  canSubmit: boolean
  loading: boolean
  error: string
  errorField: 'currentPassword' | null
}>()

const emit = defineEmits<{
  'update:currentPassword': [value: string]
  'update:newPassword': [value: string]
  'update:confirmNewPassword': [value: string]
  'submit': []
}>()

const {t} = useI18n()
const showCurrentPassword = ref(false)
const currentPasswordField = ref<{ focus?: () => void } | null>(null)

const title = computed(() => t(
    props.mode === 'change'
        ? 'preferences.password.titleChange'
        : 'preferences.password.titleSet',
))
const description = computed(() => t(
    props.mode === 'change'
        ? 'preferences.password.descriptionChange'
        : 'preferences.password.descriptionSet',
))

watch(() => props.errorField, async errorField => {
  if (errorField !== 'currentPassword') return
  await nextTick()
  currentPasswordField.value?.focus?.()
})
</script>

<template>
  <v-form @submit.prevent="emit('submit')">
    <div class="d-flex flex-column flex-sm-row align-sm-start justify-space-between ga-3 mb-6">
      <div>
        <h2 class="text-title-large font-weight-bold mb-2">{{ title }}</h2>
        <p class="text-body-medium text-medium-emphasis">{{ description }}</p>
      </div>

      <v-btn
          :to="'/preferences'"
          rounded="pill"
          variant="text"
      >
        {{ t('preferences.password.cancel') }}
      </v-btn>
    </div>

    <div class="d-flex flex-column ga-4">
      <v-text-field
          v-if="mode === 'change'"
          ref="currentPasswordField"
          :append-inner-icon="showCurrentPassword ? 'mdi:eye-off-outline' : 'mdi:eye-outline'"
          :error="errorField === 'currentPassword'"
          :hint="errorField === 'currentPassword' ? error : ''"
          :label="t('preferences.password.currentPasswordLabel')"
          :model-value="currentPassword"
          :type="showCurrentPassword ? 'text' : 'password'"
          autocomplete="current-password"
          persistent-hint
          prepend-inner-icon="mdi:lock-outline"
          rounded="xl"
          variant="outlined"
          @click:append-inner="showCurrentPassword = !showCurrentPassword"
          @update:model-value="emit('update:currentPassword', String($event ?? ''))"
      />

      <Step4Password
          class="change-password-step"
          :confirm-password="confirmNewPassword"
          :password="newPassword"
          @update:confirmPassword="emit('update:confirmNewPassword', $event)"
          @update:password="emit('update:newPassword', $event)"
      />

      <v-alert
          v-if="error && errorField !== 'currentPassword'"
          aria-live="assertive"
          rounded="xl"
          type="error"
          variant="tonal"
      >
        {{ error }}
      </v-alert>

      <v-btn
          :disabled="!canSubmit"
          :loading="loading"
          block
          color="primary"
          rounded="pill"
          type="submit"
      >
        {{ t(mode === 'change' ? 'preferences.password.submitChange' : 'preferences.password.submitSet') }}
      </v-btn>
    </div>
  </v-form>
</template>

<style scoped>
:deep(.change-password-step > .mb-6.text-center) {
  display: none;
}
</style>
