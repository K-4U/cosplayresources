<script setup lang="ts">
// @level L0-Page
definePage({
  meta: {
    titleKey: 'pageTitles.completeProfile',
    requiresAuth: true,
    hideAppChrome: true,
  },
})

import {computed, onMounted, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import InviteGate from '@/modules/users/components/auth/InviteGate.vue'
import CompleteProfileWizard from '@/modules/users/components/auth/CompleteProfileWizard.vue'
import LinkAccountPrompt from '@/modules/users/components/auth/LinkAccountPrompt.vue'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useAccountLinking} from '@/modules/users/composables/useAccountLinking'
import {useInvite} from '@/modules/users/composables/useInvite'
import {reallySignOut} from '@/modules/users/composables/useSignOut'
import {BETA} from '@amplify/modules/generic/shared/config'
import {consumeLinkVerification} from '@/modules/users/composables/linkPendingState'
import {captureHandledError} from '@/plugins/sentry'
import {findAuthProviderByKey, parseFederatedUsername} from '@amplify/modules/users/auth/auth-providers'
import {useToastStore} from '@/stores/toast'

const router = useRouter()
const {t} = useI18n()
const toast = useToastStore()
const {user, checkStatus, signInWithProvider} = useAuth()
const {
  candidate,
  checkingCandidate,
  candidateLookupFailed,
  abandoning,
  findLinkCandidate,
  beginConnectProvider,
  hasPendingProviderLink,
  completeConnectProvider,
  abandonSignup,
} = useAccountLinking()

// Initialized synchronously from sessionStorage (not left false-until-onMounted-resolves) so
// the very first render already shows the spinner instead of flashing CompleteProfileWizard --
// hasPendingProviderLink() is a plain sessionStorage read, safe to call during setup().
const autoLinking = ref(hasPendingProviderLink())
// Set while resuming a verified link, so the spinner can say a second sign-in is coming.
const reconnectingProviderLabel = ref('')

const {acceptedInvite} = useInvite()
// Closed beta: a new person (still on the provider's temporary session) needs an invite first. Asked after the lookup for an
// existing account, so members never see it. Once the account is claimed the session is native and nothing is asked again.
const needsInvite = computed(() => BETA && !acceptedInvite.value && Boolean(user.value && parseFederatedUsername(user.value.username)))
// Mounted once, then only hidden: an invite refused at the last step keeps what was filled in.
const wizardOpened = ref(false)
const leaving = ref(false)
watch([checkingCandidate, needsInvite], () => {
  if (!checkingCandidate.value && !needsInvite.value && !leaving.value) wizardOpened.value = true
})

const providerName = computed(() => user.value?.identities?.[0]?.providerName as string | undefined)

onMounted(async () => {
  await checkStatus({background: true})

  // Landed here via the "connect an additional provider" redirect (started from Preferences, or
  // by the verify-via-provider step below) rather than a normal sign-in/sign-up -- finish that
  // flow instead of the usual find-a-candidate-to-link-to wizard below.
  if (hasPendingProviderLink()) {
    autoLinking.value = true
    const {result, returnTo} = await completeConnectProvider()

    if (result === 'success') {
      await checkStatus({background: true})
      toast.success(t('preferences.linkedAccounts.connect.success'))
      void router.push(returnTo)
      return
    }

    // Linking failed (or the token was invalid/expired) -- this shadow federated user has no
    // profile and nothing else to do here, so clean it up and send the user back to sign in
    // as themselves again rather than leaving them stuck on this page.
    await abandonSignup()
    toast.error(t('preferences.linkedAccounts.connect.error'))
    void router.push('/login')
    return
  }

  // The user chose to verify ownership of an existing account through one of its already-linked
  // providers (see LinkAccountPrompt.vue). If that sign-in landed on the existing native account,
  // reconnect the provider they originally signed in with -- a second redirect, bound to this
  // now-verified account by a one-time token. If it landed on anything else (e.g. a different
  // Google account), nothing was proven, so fall through to the normal flow.
  const verification = consumeLinkVerification()
  if (verification) {
    const federated = user.value ? parseFederatedUsername(user.value.username) : undefined
    const landedOnExistingAccount = user.value !== null && !federated
    // Back on the temporary session of the provider being linked means the user simply never
    // completed (or cancelled) the verification redirect -- nothing to warn about.
    const cameBackUnverified = federated?.providerName === findAuthProviderByKey(verification.targetProvider)?.cognitoName

    if (landedOnExistingAccount) {
      autoLinking.value = true
      reconnectingProviderLabel.value = findAuthProviderByKey(verification.targetProvider)?.label ?? ''
      try {
        const started = await beginConnectProvider('/')
        if (!started) throw new Error('beginConnectProvider failed')
        await signInWithProvider(verification.targetProvider, {allowWhileSignedIn: true})
        return
      } catch (err) {
        captureHandledError(err, {context: 'CompleteProfile.resumeVerifiedLink'})
        toast.error(t('auth.linkAccount.verify.error'))
        void router.push('/')
        return
      }
    }

    if (!cameBackUnverified) {
      toast.warning(t('auth.linkAccount.verify.mismatch'))
    }
  }

  await findLinkCandidate()
})

function handleLinked() {
  void checkStatus({background: true}).then(() => router.push('/'))
}

/** No invite: the temporary account is deleted and the person can browse on as a guest. */
async function leaveWithoutInvite() {
  leaving.value = true
  await abandonSignup()
  await reallySignOut()
  void router.push('/')
}

function handleAbandoned() {
  void router.push('/login')
}
</script>

<template>
  <v-container v-if="checkingCandidate || autoLinking" class="h-full py-8">
    <div class="flex flex-col items-center justify-center w-full gap-4">
      <CenteredSpinner />
      <p
        v-if="reconnectingProviderLabel"
        aria-live="polite"
        class="text-sm text-medium-emphasis text-center"
        role="status"
      >
        {{ t('auth.linkAccount.reconnecting', {provider: reconnectingProviderLabel}) }}
      </p>
    </div>
  </v-container>

  <v-container v-else-if="candidate" class="h-full py-8">
    <v-row align="center" justify="center" style="width: 100%;">
      <v-col cols="12" lg="6">
        <LinkAccountPrompt
          :email="user?.email"
          :candidate="candidate"
          :provider-name="providerName"
          @abandoned="handleAbandoned"
          @linked="handleLinked"
        />
      </v-col>
    </v-row>
  </v-container>

  <v-container v-else-if="needsInvite && candidateLookupFailed" class="py-8">
    <v-alert class="mx-auto max-w-[560px]" type="error" variant="tonal">
      {{ t('auth.invite.lookupFailed') }}
      <template #append>
        <v-btn prepend-icon="mdi:refresh" size="small" @click="findLinkCandidate">{{ t('auth.invite.retry') }}</v-btn>
      </template>
    </v-alert>
  </v-container>

  <template v-else>
    <v-container v-if="needsInvite" class="py-8">
      <div class="mx-auto max-w-[560px]">
        <InviteGate :provider-name="providerName ?? t('auth.invite.otherProvider')">
          <template #without-invite>
            <v-btn :loading="abandoning || leaving" prepend-icon="mdi:arrow-left" @click="leaveWithoutInvite">{{ t('auth.invite.notNow') }}</v-btn>
          </template>
        </InviteGate>
      </div>
    </v-container>
    <CompleteProfileWizard v-if="wizardOpened" v-show="!needsInvite"/>
  </template>
</template>
