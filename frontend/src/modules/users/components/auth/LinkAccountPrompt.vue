<script lang="ts" setup>
// @level L1-Feature
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAccountLinking} from '@/modules/users/composables/useAccountLinking'
import {reallySignOut} from '@/modules/users/composables/useSignOut'
import {useToastStore} from '@/stores/toast'

const props = defineProps<{
  email?: string
  maskedUsername?: string | null
  providerName?: string
}>()

const emit = defineEmits<{
  linked: []
  abandoned: []
}>()

const {t} = useI18n()
const toast = useToastStore()
const {attemptsRemaining, linking, abandoning, linkAccount, abandonSignup} = useAccountLinking()

const password = ref('')
const errorMessage = ref('')
const confirmingCancel = ref(false)

const providerLabel = computed(() => props.providerName ?? 'social')

async function handleLink() {
  if (!password.value) return

  errorMessage.value = ''
  const result = await linkAccount(password.value)

  if (result === 'success') {
    toast.success(t('auth.linkAccount.successMessage'))
    emit('linked')
    return
  }

  password.value = ''

  if (result === 'invalid_password') {
    errorMessage.value = t('auth.linkAccount.invalidPassword')
    return
  }

  if (result === 'exhausted') {
    await handleAbandon(true)
    return
  }

  errorMessage.value = t('auth.linkAccount.genericError')
}

async function handleAbandon(exhausted = false) {
  await abandonSignup()
  // The federated user was just deleted server-side (AdminDeleteUser) -- signOut()'s own token
  // revocation call would otherwise throw "User does not exist" and can skip clearing local
  // storage, leaving stale tokens behind. reallySignOut() clears everything regardless.
  await reallySignOut()
  toast.warning(exhausted ? t('auth.linkAccount.attemptsExhausted') : t('auth.linkAccount.abandonedWarning'))
  emit('abandoned')
}
</script>

<template>
  <v-card class="tactile-card" elevation="0">
    <v-card-text class="pa-6 pa-md-8">
      <div class="text-headline-small font-weight-bold mb-2">
        {{ t('auth.linkAccount.title') }}
      </div>
      <p class="text-body-medium text-medium-emphasis mb-6">
        {{ t('auth.linkAccount.description', {
          email: props.email ?? '',
          maskedUsername: props.maskedUsername ?? '',
          provider: providerLabel,
        }) }}
      </p>

      <v-form @submit.prevent="handleLink">
        <v-text-field
          v-model="password"
          :aria-describedby="errorMessage ? 'link-account-error' : undefined"
          autocomplete="current-password"
          autofocus
          :disabled="linking || abandoning"
          :error-messages="errorMessage ? [errorMessage] : []"
          :label="t('auth.linkAccount.passwordLabel')"
          type="password"
          variant="outlined"
        />

        <div class="text-body-small text-medium-emphasis mb-4">
          {{ t('auth.linkAccount.attemptsRemaining', attemptsRemaining) }}
        </div>

        <div class="d-flex ga-3 justify-end">
          <v-btn
            :disabled="linking || abandoning"
            variant="text"
            @click="confirmingCancel = true"
          >
            {{ t('auth.linkAccount.cancelButton') }}
          </v-btn>
          <v-btn
            color="primary"
            :disabled="!password"
            :loading="linking"
            type="submit"
          >
            {{ t('auth.linkAccount.linkButton') }}
          </v-btn>
        </div>
      </v-form>

      <div class="text-center mt-4">
        <a class="text-body-small text-medium-emphasis" href="mailto:support@cosplayresources.nl">
          {{ t('auth.linkAccount.contactSupport') }}
        </a>
      </div>
    </v-card-text>

    <v-dialog v-model="confirmingCancel" max-width="440">
      <v-card class="tactile-card" elevation="0">
        <v-card-title class="text-headline-small">
          {{ t('auth.linkAccount.cancelConfirmTitle') }}
        </v-card-title>
        <v-card-text class="text-body-medium">
          {{ t('auth.linkAccount.cancelConfirmMessage') }}
        </v-card-text>
        <v-card-actions class="pa-4 pt-0 ga-2">
          <v-spacer />
          <v-btn variant="text" @click="confirmingCancel = false">
            {{ t('common.cancel') }}
          </v-btn>
          <v-btn
            color="error"
            :loading="abandoning"
            variant="tonal"
            @click="confirmingCancel = false; handleAbandon()"
          >
            {{ t('auth.linkAccount.cancelButton') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>
