<script setup lang="ts">
import {nextTick, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'

const props = defineProps<{
  loading: boolean
  state: 'idle' | 'requested' | 'error'
  errorMessage: string
  successMessage: string
  emailErrorMessages?: string
}>()

const email = defineModel<string>('email', {required: true})

const emit = defineEmits<{
  'submit': []
  'continue-to-confirm': []
}>()

const {t} = useI18n()
const emailField = ref<{ focus?: () => void } | null>(null)
const statusMessageRef = ref<HTMLElement | null>(null)

watch(() => props.state, async state => {
  if (state !== 'requested') return
  await nextTick()
  statusMessageRef.value?.focus()
})

function focusEmailField() {
  emailField.value?.focus?.()
}

defineExpose({focusEmailField})
</script>

<template>
  <div>
    <h2 class="text-2xl font-heading font-bold mb-4">{{ t('auth.forgotPassword.columnA.title') }}</h2>

    <v-form @submit.prevent="emit('submit')">
      <v-text-field
          ref="emailField"
          :error-messages="emailErrorMessages"
          :label="t('auth.forgotPassword.columnA.emailLabel')"
          :model-value="email"
          autocomplete="username"
          class="mb-4"
          prepend-inner-icon="mdi:email-outline"
          rounded="xl"
          type="email"
          variant="outlined"
          @update:model-value="email = String($event ?? '')"
      />

      <v-btn prepend-icon="mdi:send-outline"
          :loading="loading"
          block
          color="primary"
          type="submit"
      >
        {{ t('auth.forgotPassword.columnA.submit') }}
      </v-btn>
    </v-form>

    <div
        v-if="successMessage || errorMessage"
        ref="statusMessageRef"
        :aria-live="state === 'error' ? 'assertive' : 'polite'"
        class="mt-4"
        tabindex="-1"
    >
      <v-alert
          :type="state === 'error' ? 'error' : 'success'"
          rounded="xl"
          variant="tonal"
      >
        {{ state === 'error' ? errorMessage : successMessage }}
      </v-alert>

      <v-btn append-icon="mdi:arrow-right"
          v-if="state === 'requested'"
          block
          class="mt-4"
          color="primary"
          @click="emit('continue-to-confirm')"
      >
        {{ t('auth.forgotPassword.columnA.continueToConfirm') }}
      </v-btn>
    </div>
  </div>
</template>
