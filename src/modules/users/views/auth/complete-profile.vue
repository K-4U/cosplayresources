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
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import CompleteProfileWizard from '@/modules/users/components/auth/CompleteProfileWizard.vue'
import LinkAccountPrompt from '@/modules/users/components/auth/LinkAccountPrompt.vue'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useAccountLinking} from '@/modules/users/composables/useAccountLinking'

const router = useRouter()
const {user, checkStatus} = useAuth()
const {candidate, checkingCandidate, findLinkCandidate} = useAccountLinking()

const autoLinking = ref(false)

const providerName = computed(() => user.value?.identities?.[0]?.providerName as string | undefined)

onMounted(async () => {
  await checkStatus({background: true})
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
