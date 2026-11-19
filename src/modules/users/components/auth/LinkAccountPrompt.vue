<script lang="ts" setup>
// @level L1-Feature
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {findAuthProviderByKey} from '@amplify/shared/auth-providers'
import {useAccountLinking, type LinkCandidate} from '@/modules/users/composables/useAccountLinking'
import {startLinkVerification, clearLinkVerification} from '@/modules/users/composables/linkPendingState'
import {useAuth} from '@/modules/users/composables/useAuth'
import {captureHandledError} from '@/plugins/sentry'
import {reallySignOut} from '@/modules/users/composables/useSignOut'
import {useToastStore} from '@/stores/toast'

const props = defineProps<{
  email?: string
  // What the existing account can be verified with -- password and/or already-linked providers.
  candidate: LinkCandidate
  // Name of the provider the user just signed in with (the one being linked), e.g. 'Discord'.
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

const {signInWithProvider} = useAuth()

const providerLabel = computed(() => props.providerName ?? 'social')
const targetProvider = computed(() => findAuthProviderByKey(props.providerName))
// Only providers that are linked to the existing account AND still enabled can be used to verify.
const verifyProviders = computed(() => props.candidate.linkedProviders
    .map(findAuthProviderByKey)
    .filter((provider): provider is NonNullable<typeof provider> => Boolean(provider?.enabled)))
const hasNoMethods = computed(() => !props.candidate.hasPassword && verifyProviders.value.length === 0)
const redirectingTo = ref<string | null>(null)

// Proves ownership through an already-linked provider. Cognito only holds one session, so this
// signs the user into the existing account via that provider (replacing the temporary session);
// complete-profile.vue then resumes by reconnecting the original provider to that account.
async function handleVerifyWithProvider(providerKey: string) {
  if (!targetProvider.value) return

  errorMessage.value = ''
  redirectingTo.value = providerKey
  startLinkVerification(targetProvider.value.key)

  try {
    await signInWithProvider(providerKey, {allowWhileSignedIn: true})
  } catch (err) {
    clearLinkVerification()
    redirectingTo.value = null
    captureHandledError(err, {context: 'LinkAccountPrompt.verifyWithProvider'})
    errorMessage.value = t('auth.linkAccount.genericError')
  }
}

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
          maskedUsername: props.candidate.maskedUsername ?? '',
          provider: providerLabel,
        }) }}
      </p>

      <v-alert
        v-if="hasNoMethods"
        class="mb-6"
        type="warning"
        variant="tonal"
      >
        {{ t('auth.linkAccount.noMethods') }}
      </v-alert>

      <div v-if="verifyProviders.length > 0" class="d-flex flex-column ga-3 mb-4">
        <v-btn
          v-for="provider in verifyProviders"
          :key="provider.key"
          :aria-label="t('auth.linkAccount.verifyWithProvider', {provider: provider.label})"
          :disabled="linking || abandoning || redirectingTo !== null"
          :loading="redirectingTo === provider.key"
          :prepend-icon="provider.icon"
          block
          class="justify-start px-4"
          variant="outlined"
          @click="handleVerifyWithProvider(provider.key)"
        >
          {{ t('auth.linkAccount.verifyWithProvider', {provider: provider.label}) }}
        </v-btn>
      </div>

      <p v-if="verifyProviders.length > 0" class="text-body-small text-medium-emphasis mb-4">
        {{ t('auth.linkAccount.reloginHint', {provider: targetProvider?.label ?? providerLabel}) }}
      </p>

      <div
        v-if="verifyProviders.length > 0 && props.candidate.hasPassword"
        class="d-flex align-center mb-4"
      >
        <v-divider aria-hidden="true" />
        <span class="px-4 text-body-medium text-medium-emphasis text-no-wrap">
          {{ t('auth.linkAccount.orPassword') }}
        </span>
        <v-divider aria-hidden="true" />
      </div>

      <v-alert
        v-if="errorMessage && !props.candidate.hasPassword"
        class="mb-4"
        type="error"
        variant="tonal"
      >
        {{ errorMessage }}
      </v-alert>

      <v-form v-if="props.candidate.hasPassword" @submit.prevent="handleLink">
        <v-text-field
          v-model="password"
          :aria-describedby="errorMessage ? 'link-account-error' : undefined"
          autocomplete="current-password"
          :autofocus="verifyProviders.length === 0"
          :disabled="linking || abandoning || redirectingTo !== null"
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

      <div v-else class="d-flex justify-end">
        <v-btn
          :disabled="linking || abandoning"
          variant="text"
          @click="confirmingCancel = true"
        >
          {{ t('auth.linkAccount.cancelButton') }}
        </v-btn>
      </div>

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
