<script setup lang="ts">
// @level L0-Page
definePage({
  meta: {
    titleKey: 'pageTitles.logout',
    hideAppChrome: true,
  },
})

import {onMounted} from 'vue'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import {useModuleSettingsStore} from '@/stores/moduleSettings'
import {reallySignOut, redirectToHostedUiLogout} from '@/modules/users/composables/useSignOut'

// A dedicated route (rather than only a signOut() call buried in a menu item) so sign-out can
// also be triggered directly via a link/URL -- e.g. "sign out everywhere" support emails,
// bookmarked logout links, or automated tests -- without duplicating the sign-out sequence.
const moduleSettings = useModuleSettingsStore()

onMounted(async () => {
  await reallySignOut()
  moduleSettings.clearCloudUser()

  // End Cognito's Hosted UI session too (see redirectToHostedUiLogout); it sends the browser back
  // to the app root once done. Otherwise a stale Hosted UI cookie makes the next social sign-in fail.
  if (redirectToHostedUiLogout()) return

  // A hard navigation (not router.push) is intentional -- see reallySignOut()'s doc comment.
  window.location.href = '/login'
})
</script>

<template>
  <v-container class="h-full py-8">
    <CenteredSpinner />
  </v-container>
</template>
