<script lang="ts" setup>
// @level L1-Feature
import {computed, ref} from 'vue'
import {toTypedSchema} from '@vee-validate/zod'
import {useForm} from 'vee-validate'
import {useI18n} from 'vue-i18n'
import {z} from 'zod'
import {findAuthProviderByKey} from '@amplify/modules/users/auth/auth-providers'
import {CONTACT_EMAIL} from '@/config/legal'
import {createExistingPasswordSchema} from '@/modules/users/constants/authValidation'
import {validateOnceFlagged} from '@/utils/formValidation'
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

const schema = z.object({password: createExistingPasswordSchema(t)})
const {defineField, errors, handleSubmit, setFieldError} = useForm<z.infer<typeof schema>>({
  validationSchema: toTypedSchema(schema),
  initialValues: {password: ''},
})
const [password] = defineField('password', validateOnceFlagged)
const verifyError = ref('')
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

  verifyError.value = ''
  redirectingTo.value = providerKey
  startLinkVerification(targetProvider.value.key)

  try {
    await signInWithProvider(providerKey, {allowWhileSignedIn: true})
  } catch (err) {
    clearLinkVerification()
    redirectingTo.value = null
    captureHandledError(err, {context: 'LinkAccountPrompt.verifyWithProvider'})
    verifyError.value = t('auth.linkAccount.genericError')
  }
}

const handleLink = handleSubmit(async values => {
  const result = await linkAccount(values.password)

  if (result === 'success') {
    toast.success(t('auth.linkAccount.successMessage'))
    emit('linked')
    return
  }

  password.value = ''

  if (result === 'invalid_password') {
    setFieldError('password', t('auth.linkAccount.invalidPassword'))
    return
  }

  if (result === 'exhausted') {
    await handleAbandon(true)
    return
  }

  setFieldError('password', t('auth.linkAccount.genericError'))
})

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
  <v-card class="">
    <v-card-text class="p-6 md:p-8">
      <div class="text-2xl font-heading font-bold mb-2">
        {{ t('auth.linkAccount.title') }}
      </div>
      <p class="text-sm text-medium-emphasis mb-6">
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

      <div v-if="verifyProviders.length > 0" class="flex flex-col gap-3 mb-4">
        <v-btn
          v-for="provider in verifyProviders"
          :key="provider.key"
          :aria-label="t('auth.linkAccount.verifyWithProvider', {provider: provider.label})"
          :disabled="linking || abandoning || redirectingTo !== null"
          :loading="redirectingTo === provider.key"
          :prepend-icon="provider.icon"
          block
          class="justify-start"
          @click="handleVerifyWithProvider(provider.key)"
        >
          {{ t('auth.linkAccount.verifyWithProvider', {provider: provider.label}) }}
        </v-btn>
      </div>

      <p v-if="verifyProviders.length > 0" class="text-xs text-medium-emphasis mb-4">
        {{ t('auth.linkAccount.reloginHint', {provider: targetProvider?.label ?? providerLabel}) }}
      </p>

      <div
        v-if="verifyProviders.length > 0 && props.candidate.hasPassword"
        class="flex items-center mb-4"
      >
        <v-divider aria-hidden="true" />
        <span class="px-4 text-sm text-medium-emphasis whitespace-nowrap">
          {{ t('auth.linkAccount.orPassword') }}
        </span>
        <v-divider aria-hidden="true" />
      </div>

      <v-alert
        v-if="verifyError"
        class="mb-4"
        type="error"
        variant="tonal"
      >
        {{ verifyError }}
      </v-alert>

      <v-form v-if="props.candidate.hasPassword" @submit.prevent="handleLink">
        <v-text-field
          v-model="password"
          autocomplete="current-password"
          :autofocus="verifyProviders.length === 0"
          :disabled="linking || abandoning || redirectingTo !== null"
          :error-messages="errors.password"
          :label="t('auth.linkAccount.passwordLabel')"
          type="password"
          variant="outlined"
        />

        <div class="text-xs text-medium-emphasis mb-4">
          {{ t('auth.linkAccount.attemptsRemaining', attemptsRemaining) }}
        </div>

        <div class="flex gap-3 justify-end">
          <v-btn prepend-icon="mdi:close"
            :disabled="linking || abandoning"
            @click="confirmingCancel = true"
          >
            {{ t('auth.linkAccount.cancelButton') }}
          </v-btn>
          <v-btn prepend-icon="mdi:link-variant"
            color="primary"
            :loading="linking"
            type="submit"
          >
            {{ t('auth.linkAccount.linkButton') }}
          </v-btn>
        </div>
      </v-form>

      <div v-else class="flex justify-end">
        <v-btn prepend-icon="mdi:close"
          :disabled="linking || abandoning"
          @click="confirmingCancel = true"
        >
          {{ t('auth.linkAccount.cancelButton') }}
        </v-btn>
      </div>

      <div class="text-center mt-4">
        <a :href="`mailto:${CONTACT_EMAIL}`" class="text-xs text-medium-emphasis">
          {{ t('auth.linkAccount.contactSupport') }}
        </a>
      </div>
    </v-card-text>

    <v-dialog v-model="confirmingCancel" max-width="440">
      <v-card class="">
        <v-card-title class="text-2xl font-heading">
          {{ t('auth.linkAccount.cancelConfirmTitle') }}
        </v-card-title>
        <v-card-text class="text-sm">
          {{ t('auth.linkAccount.cancelConfirmMessage') }}
        </v-card-text>
        <v-card-actions class="p-4 pt-0 gap-2">
          <v-spacer />
          <v-btn prepend-icon="mdi:close" @click="confirmingCancel = false">
            {{ t('common.cancel') }}
          </v-btn>
          <v-btn prepend-icon="mdi:close"
            color="error"
            :loading="abandoning"
            @click="confirmingCancel = false; handleAbandon()"
          >
            {{ t('auth.linkAccount.cancelButton') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>
