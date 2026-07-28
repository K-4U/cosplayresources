<script setup lang="ts">
// @level L0-Page
definePage({
  meta: {
    requiresAuth: true,
    hideAppChrome: true,
  },
})

import {computed, onMounted, ref} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import CompleteProfileWizard from '@/modules/users/components/auth/CompleteProfileWizard.vue'
import LinkAccountPrompt from '@/modules/users/components/auth/LinkAccountPrompt.vue'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useAccountLinking} from '@/modules/users/composables/useAccountLinking'
import {useToastStore} from '@/stores/toast'

const router = useRouter()
const {t} = useI18n()
const toast = useToastStore()
const {user, checkStatus} = useAuth()
const {
  candidate,
  checkingCandidate,
  findLinkCandidate,
  hasPendingProviderLink,
  completeConnectProvider,
  abandonSignup,
} = useAccountLinking()

// Initialized synchronously from sessionStorage (not left false-until-onMounted-resolves) so
// the very first render already shows the spinner instead of flashing CompleteProfileWizard --
// hasPendingProviderLink() is a plain sessionStorage read, safe to call during setup().
const autoLinking = ref(hasPendingProviderLink())

const providerName = computed(() => user.value?.identities?.[0]?.providerName as string | undefined)

onMounted(async () => {
  await checkStatus({background: true})

  // Landed here via the "connect an additional provider" redirect (started from Preferences)
  // rather than a normal sign-in/sign-up -- finish that flow instead of the usual
  // find-a-candidate-to-link-to wizard below.
  if (hasPendingProviderLink()) {
    autoLinking.value = true
    const result = await completeConnectProvider()

    if (result === 'success') {
      await checkStatus({background: true})
      toast.success(t('preferences.linkedAccounts.connectSuccess'))
      void router.push('/preferences')
      return
    }

    // Linking failed (or the token was invalid/expired) -- this shadow federated user has no
    // profile and nothing else to do here, so clean it up and send the user back to sign in
    // as themselves again rather than leaving them stuck on this page.
    await abandonSignup()
    toast.error(t('preferences.linkedAccounts.connectError'))
    void router.push('/login')
    return
  }

  const result = await findLinkCandidate()

  if (result === 'auto-linked') {
    // The account was already silently linked and re-authenticated as the existing native
    // user -- refresh session/profile state before redirecting so the app reflects that
    // account immediately, rather than showing a stale view of the old federated session.
    autoLinking.value = true
    await checkStatus({background: true})
    void router.push('/')
  }
})

function handleLinked() {
  void checkStatus({background: true}).then(() => router.push('/'))
}

function handleAbandoned() {
  void router.push('/login')
}
</script>

<template>
  <v-container v-if="checkingCandidate || autoLinking" class="fill-height py-8">
    <CenteredSpinner />
  </v-container>

  <v-container v-else-if="candidate" class="fill-height py-8">
    <v-row align="center" justify="center" style="width: 100%;">
      <v-col cols="12" lg="6">
        <LinkAccountPrompt
          :email="user?.email"
          :masked-username="candidate.maskedUsername"
          :provider-name="providerName"
          @abandoned="handleAbandoned"
          @linked="handleLinked"
        />
      </v-col>
    </v-row>
  </v-container>

  <CompleteProfileWizard v-else />
</template>
