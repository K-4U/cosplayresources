<script setup lang="ts">
// @level L0-Page
definePage({
  meta: {
    titleKey: 'pageTitles.logout',
    hideAppChrome: true,
  },
})

import {onMounted} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import {useModuleSettingsStore} from '@/stores/moduleSettings'
import {reallySignOut, redirectToHostedUiLogout} from '@/modules/users/composables/useSignOut'
import {isPublicRoute, rememberLogoutReturn, safeReturnPath} from '@/modules/users/utils/returnTarget'

// A dedicated route (rather than only a signOut() call buried in a menu item) so sign-out can
// also be triggered directly via a link/URL -- e.g. "sign out everywhere" support emails,
// bookmarked logout links, or automated tests -- without duplicating the sign-out sequence.
const moduleSettings = useModuleSettingsStore()
const route = useRoute()
const router = useRouter()

// The page the person signed out on, when a guest may open it too; anything else lands on the login page.
function pageToStayOn(): string | null {
  const target = safeReturnPath(route.query.redirect)
  return target && isPublicRoute(router.resolve(target)) ? target : null
}

onMounted(async () => {
  const stayOn = pageToStayOn()
  await reallySignOut()
  moduleSettings.clearCloudUser()

  // End Cognito's Hosted UI session too (see redirectToHostedUiLogout); it sends the browser back
  // to the app root once done. Otherwise a stale Hosted UI cookie makes the next social sign-in fail.
  // It returns to the app root, where the router guard picks the page up again.
  rememberLogoutReturn(stayOn)
  if (redirectToHostedUiLogout()) return
  rememberLogoutReturn(null)

  // A hard navigation (not router.push) is intentional -- see reallySignOut()'s doc comment.
  // A plain /logout link (no page to return to) ends on the login page; a page that needs an account ends on home.
  window.location.href = stayOn ?? (route.query.redirect ? '/' : '/login')
})
</script>

<template>
  <v-container class="h-full py-8">
    <CenteredSpinner />
  </v-container>
</template>
